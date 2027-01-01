import jwt from "jsonwebtoken";
import { Request,Response } from "express";
// import { email } from "zod";


export const githubCallback = async (req:Request,res:Response)=>{
       
    const {user,accessToken} = req.user as any
    
    const token = jwt.sign({id:user.id,email:user.email,accessToken},process.env.JWT_SECRET as string,{expiresIn:"7d"});

    res.cookie("token",token,{
        httpOnly:true,
        secure:process.env.NODE_ENV === "production",
        sameSite:process.env.NODE_ENV === "production" ? "none" : "lax",
        maxAge:7*24*60*60*1000 // 7 days
    }); 

    const frontendUrl = new URL(process.env.FRONTEND_URL as string);
    frontendUrl.searchParams.set("auth", "success");
    res.redirect(frontendUrl.toString());

}

export const logout = (req:Request,res:Response)=>{
    res.clearCookie("token");
    res.status(200).json({message:"Logout successful"});
}

export const getMe = (req:Request,res:Response)=>{
    const {id,email} = req.user as {id:string,email:string};
    res.status(200).json({user:{id,email}});
}