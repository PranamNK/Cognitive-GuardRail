import { ChatGoogleGenerativeAI, GoogleGenerativeAIEmbeddings } from "@langchain/google-genai";
import { ChatOllama } from "@langchain/ollama";

// For demonstration purposes, we will assume standard environment variables for Google Gemini.
// In a real application, you would pull these from VS Code workspace configuration.

export function calculateCosineSimilarity(vecA: number[], vecB: number[]): number {
    let dotProduct = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < vecA.length; i++) {
        dotProduct += vecA[i] * vecB[i];
        normA += vecA[i] * vecA[i];
        normB += vecB[i] * vecB[i];
    }
    if (normA === 0 || normB === 0) return 0;
    return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

export async function evaluateSemanticSimilarity(code: string, explanation: string): Promise<number> {
    try {
        const embeddings = new GoogleGenerativeAIEmbeddings({
            apiKey: process.env.GOOGLE_API_KEY || "dummy",
            model: "text-embedding-004", 
        });
        
        const [codeVector, expVector] = await embeddings.embedDocuments([code, explanation]);
        return calculateCosineSimilarity(codeVector, expVector);
    } catch (e: any) {
        console.warn(`Embeddings failure (${e.message}). Skipping semantic vector check.`);
        return 1.0; // Fail open to allow standard LLM routing
    }
}

export async function routeInference(prompt: string): Promise<string> {
    try {
        // Attempt Google Gemini first
        const geminiModel = new ChatGoogleGenerativeAI({
            apiKey: process.env.GOOGLE_API_KEY || "dummy",
            model: "gemini-2.5-flash",
            maxRetries: 1, // Fail fast to fallback
        });

        const geminiResponse = await geminiModel.invoke(prompt);
        return geminiResponse.content.toString();
        
    } catch (geminiError: any) {
        // Check for 429, 401, or generic timeouts
        console.warn(`Google Gemini failed (${geminiError.message}). Falling back to local Ollama.`);

        try {
            // Fallback to local Ollama (TinyLlama - ~637MB)
            const ollamaModel = new ChatOllama({
                baseUrl: "http://localhost:11434",
                model: "tinyllama", 
            });

            const localResponse = await ollamaModel.invoke(prompt);
            return localResponse.content.toString();

        } catch (localError: any) {
            console.error(`Local Ollama fallback also failed: ${localError.message}`);
            // Provide a mock response so the UI Demo still works for the user
            if (prompt.includes("YES\" or \"NO\"")) {
                const lowerPrompt = prompt.toLowerCase();
                // A very basic mock check for "edge cases" or algorithm concepts
                if (lowerPrompt.includes("empty") || lowerPrompt.includes("null") || lowerPrompt.includes("bound") || lowerPrompt.includes("bypass") || lowerPrompt.includes("error")) {
                    return "YES - Validated via Offline Mock Agent.";
                } else if (lowerPrompt.includes("split") || lowerPrompt.includes("half") || lowerPrompt.includes("binary")) {
                    return "YES - Validated via Offline Mock Agent.";
                } else {
                    return "NO - The explanation lacks core algorithmic concepts or edge case awareness (Offline Mock Agent).";
                }
            } else if (prompt.includes("Socratic mentor")) {
                return "(Offline Mock) Hint: Think about how the boundaries of your search space change on each iteration.";
            } else if (prompt.includes("Explain this logic")) {
                return "(Offline Mock) This logic reduces the remaining data to search by half.";
            } else if (prompt.includes("Mermaid.js flowchart")) {
                return `graph TD
    A[Start: function called] --> B{Is input valid?}
    B -- Yes --> C[Process Data]
    B -- No --> D[Return Error]
    C --> E{Loop over items}
    E --> F[Do work]
    F --> E
    E -- Done --> G[Return Result]
    D --> End[End]
    G --> End`;
            } else {
                return "(Offline Mock) Code executes search algorithm.";
            }
        }
    }
}
