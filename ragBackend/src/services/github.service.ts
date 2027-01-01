import { Octokit } from "@octokit/rest";
import prisma from "../config/prisma";


export interface RawFile{
  path : string;
  content : string;
  language : string;
}

export interface RepoMetaData{
  name : string;
  owner  : string;
  description : string;
  fullname : string;
  isPrivate : boolean;
  latestCommit : Date;
}
const BLOCKED_EXTENSIONS = [
  ".png", ".jpg", ".jpeg", ".gif", ".svg", ".ico", ".webp",  // images
  ".ttf", ".woff", ".woff2", ".eot",                          // fonts
  ".map",                                                      // source maps
  ".lock",                                                     // lockfiles
  ".exe", ".bin", ".dll", ".so",                              // executables/binaries
  ".zip", ".tar", ".gz",                                      // archives
  ".pdf", ".docx",
  ".mp4", ".mov", ".webm", ".mp3", ".wav", ".ogg",
".avif", ".bmp", ".tiff", ".otf", ".jar", ".7z", ".rar",
".snap", ".min.js", ".min.css",                                            // documents
];
const BLOCKED_PATHS = [
  "node_modules/",
  "vendor/",
  "dist/",
  "build/",
  ".git/",
  ".next/",
  "coverage/",
  "target/",
  "__pycache__/",
  "bin/",
  "obj/",
  ".pytest_cache/",
]

const isSupported = (filePath: string):boolean=>{
     if(BLOCKED_PATHS.some(blockedpath=>filePath.includes(blockedpath)) || BLOCKED_EXTENSIONS.some(ext=>filePath.endsWith(ext)))
      return false;
    return true;
}

const getLanguage=(filePath:string):string=>{
  const extention = filePath.split('.').pop();
  if(!extention) return "unknown";
  switch(extention){
    case "ts":
    case "tsx":
      return "typescript";
    case "js":
    case "jsx":
      return "javascript";
    case "py":
      return "python";
    case "java":
      return "java";
    case "c":
    case "h":
      return "c";
    case "cpp":
    case "hpp":
      return "cpp";
    case "go":
      return "go";
    case "rb":
      return "ruby";
    case "php":
      return "php";
    case "html":
    case "css":
      return "html";
    case "json":
      return "json";
    case "rs":
      return "rust";
    case "md":
    case "mdx":
      return "markdown";
    default:
      return "unknown";
  }
}

const MAX_FILE_SIZE = 3 * 1024 * 1024; // 2MB in bytes


export const parseOwnerAndRepo = (repoUrl: string): { owner: string; repo: string } => {
  const regex = /github\.com[:\/]([^\/]+)\/([^\/]+)(?:\.git)?/;
  const match = repoUrl.match(regex);
  if (!match) {
    throw new Error("Invalid GitHub repository URL");
  }
  const [ ,owner, repo] = match;
  console.log("Parsed owner:", owner);
  console.log("Parsed repo:", repo);
  return { owner, repo: repo.replace(".git", '') };
};

const fetchFileList =  async (octokit:Octokit,owner:string,repo:string):Promise<string[]>=>{
  const {data} = await octokit.repos.get({owner,repo});
  const default_branch = data.default_branch;

 const  {data:tree} = await octokit.git.getTree({owner,repo,tree_sha:default_branch,recursive:'1'});

 return tree.tree
  .filter(item => {
    if (!item.path || item.type !== "blob") return false;
    if (!isSupported(item.path)) return false;
    if (item.size && item.size > MAX_FILE_SIZE) {
      console.warn(`⚠️  Skipping oversized file: ${item.path} (${(item.size / 1024).toFixed(1)}KB)`);
      return false;
    }
    return true;
  })
  .map(item => item.path as string);
}

const fetchFileContent = async (octokit: Octokit, repo: string, owner: string,path: string=""):Promise<RawFile | null> => {

  try{

    
     const {data:fileData} = await octokit.repos.getContent({owner,repo,path});

     if( 'content' in fileData && fileData.content){
        return {
          path,
          content : Buffer.from(fileData.content,"base64").toString('utf-8'),
          language  : getLanguage(path)
        }
     }

     return null;
    }
    catch{
      return null;
    }

  
  }

 

const fetchRepoMetaData  = async(ocktokit: Octokit, repo: string, owner: string):Promise<RepoMetaData>=>{
     const [repoData, commit] = await Promise.all([ocktokit.repos.get({repo, owner}),ocktokit.repos.listCommits({repo, owner, per_page: 1})]);
     const commits = commit.data;
     const latestCommit = commits[0]?.commit?.committer?.date? new Date(commits[0]?.commit?.committer?.date) : new Date(repoData.data.updated_at)
     return {
      name : repoData.data.name,
      owner : repoData.data.owner.login,
      description : repoData.data.description || "",
      fullname : repoData.data.full_name,
      isPrivate : repoData.data.private,
      latestCommit
     }
}

export const fetchAndProcessRepo = async(pat:string,repoUrl:string,batchSize:number,onBatch : (files:RawFile[])=>Promise<void>,checkpoint:number):Promise<RepoMetaData>=>{
  const ocktokit = new Octokit({auth:pat});
  const {owner,repo} = parseOwnerAndRepo(repoUrl);
  const [metaData,filePaths] = await Promise.all([fetchRepoMetaData(ocktokit,repo,owner),fetchFileList(ocktokit,owner,repo)]);

  if(filePaths.length>7000){
    throw new Error(`Repository ${metaData.fullname} has too many files (${filePaths.length}). Maximum allowed is 7000.`);
  }
  
  let update = await prisma.repository.update({where:{fullName:metaData.fullname},data:{status:'ingesting'}})
  

  console.log(`Starting to fetch files from ${metaData.fullname}. Total files: ${filePaths.length}. Starting from checkpoint: ${checkpoint}`);


  
  
  for (let i=checkpoint;i<filePaths.length;i+=batchSize){

    const batch = filePaths.slice(i,i+batchSize);
    while(true){
      try{
    const filesWithContent = await Promise.all(batch.map(path=>(fetchFileContent(ocktokit,repo,owner,path))));

    const validFiles = filesWithContent.filter((f):f is RawFile=>f!==null);

    await onBatch(validFiles);
    break;
      }
      catch(error:any){
        if(error.status!== 403) throw error;

        console.error("Error fetching batch, retrying...",error);

        const headers = error.response?.headers ?? {};
const message = String(error.message ?? "");

const isRateLimit =
  error.status === 429 ||
  (error.status === 403 &&
    (headers["retry-after"] != null ||
      headers["x-ratelimit-remaining"] === "0" ||
      /rate limit|abuse detection/i.test(message)));

     if (!isRateLimit) throw error;

      // Wait, then retry this batch.

      const retryAfter = Number(headers["retry-after"]);
      const resetAt = Number(headers["x-ratelimit-reset"]);
      const waitMs = retryAfter
        ? retryAfter * 1000
        : resetAt
          ? Math.max(0, resetAt * 1000 - Date.now()) + 1000
          : 60_000;

      await new Promise(resolve => setTimeout(resolve, waitMs));
      }
    }
    
    console.log(`📂 Fetched files ${i + 1}–${Math.min(i + batchSize, filePaths.length)} of ${filePaths.length}`);

    if (global.gc) global.gc();

  }

  return metaData;
  

}