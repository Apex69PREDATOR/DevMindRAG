import openaiClient from "../config/openai";
export const rewriteQuery = async (
  question: string,
  history: { question: string; answer: string }[]
): Promise<string> => {
  if (history.length === 0) return question;   // first question, nothing to resolve

  const transcript = history
    .map(h => `User: ${h.question}\nAssistant: ${h.answer}`)
    .join("\n\n");

  try {
    const res = await openaiClient.chat.completions.create({
      model: "gpt-6-luna",
      messages: [
        { role: "user", content: `Conversation:\n${transcript}\n\nFollow-up question: ${question}` },
        {
            role : "system",
            content : "Rewrite the follow-up question as a standalone search query about a codebase," +
            "using the conversation to resolve pronouns and references." +
            "If it is already standalone, return it unchanged. Output only the query." + 
            "If the prompt is about explaining the codebase, add reference to readme or documentation files in the query.",
        }
      ]
    });
    const text = res.choices[0].message.content?.trim() || question;
    console.log("Rewritten query:", text);
    
    return text || question;
  } catch {
    return question;   // a failed rewrite must never fail the request
  }
};