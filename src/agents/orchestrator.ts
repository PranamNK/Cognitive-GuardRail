import { unverifiedASTNodes } from '../astTracker';
import * as vscode from 'vscode';
import { generateText } from 'ai';


import { routeInference } from './llmRouter';

export async function invokeSocraticAgent(uri: string, blockIndex: number): Promise<string> {
    const blocks = unverifiedASTNodes.get(uri);
    if (!blocks || blocks.length <= blockIndex) {
        throw new Error("Block not found");
    }

    const code = blocks[blockIndex].text;

    const prompt = `
    You are a Socratic Mentor for a programming student. 
    Review the following code block:
    
    ${code}
    
    Give the student 3 conceptual hints or probes to test if they understand the logic of this code.
    DO NOT reveal the code itself in your response. Focus on the core algorithmic concept.
    `;

    const response = await routeInference(prompt);
    return response;
}

export async function invokeAssessorAgent(uri: string, blockIndex: number): Promise<string> {
   const blocks = unverifiedASTNodes.get(uri);
    if (!blocks || blocks.length <= blockIndex) {
        throw new Error("Block not found");
    }

    const code = blocks[blockIndex].text;

     const prompt = `
    Review the following code block:
    
    ${code}
    
    Generate a multiple-choice question to assess the developer's understanding of this exact code block.
    Include 4 options and clearly indicate the correct answer.
    `;

    const response = await routeInference(prompt);
    return response;
}

export async function invokeVerifierAgent(userAnswer: string, assessmentContext: string): Promise<boolean> {
     const prompt = `
    Given the assessment context:
    ${assessmentContext}
    
    And the user's answer:
    ${userAnswer}
    
    Did the user answer correctly? Respond with exactly "YES" or "NO".
    `;

    const response = await routeInference(prompt);
    return response.trim().toUpperCase() === 'YES';
}
