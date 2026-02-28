import * as vscode from 'vscode';
import { unverifiedASTNodes, UnverifiedCodeBlockDecoration } from '../astTracker';
import { routeInference, evaluateSemanticSimilarity } from '../agents/llmRouter';

let currentPanel: vscode.WebviewPanel | undefined = undefined;

export function showSimulationChallengeModal(context: vscode.ExtensionContext) {
    const editor = vscode.window.activeTextEditor;
    if (!editor) return;

    const uri = editor.document.uri.toString();
    const blocks = unverifiedASTNodes.get(uri);
    
    if (!blocks || blocks.length === 0) return;

    const codeContext = blocks[0].text;

    if (currentPanel) {
        currentPanel.reveal(vscode.ViewColumn.Beside);
    } else {
        currentPanel = vscode.window.createWebviewPanel(
            'simulationChallenge',
            '🛑 Strict Mode: Simulation Challenge',
            vscode.ViewColumn.Beside,
            {
                enableScripts: true,
                retainContextWhenHidden: true
            }
        );

        currentPanel.webview.html = getModalHtml(codeContext);

        currentPanel.webview.onDidReceiveMessage(
            async message => {
                switch (message.type) {
                    case 'submitChallenge':
                        const userAnswer = message.answer;
                        
                        // We ask the LLM to grade it as a simulation challenge.
                        const prompt = `
You are a Strict Code Verifier. The user pasted this code:
\`\`\`
${codeContext}
\`\`\`
We asked the user: "What happens if we pass empty/null arrays or extreme edge cases into this logic?"
The user responded with: "${userAnswer}"

Does the user's explanation demonstrate they understand the edge cases and how the memory simulation behaves?
Respond with exactly "YES" or "NO".`;

                        try {
                            // 1. Semantic Evaluation (Math Check)
                            const similarity = await evaluateSemanticSimilarity(codeContext, userAnswer);
                            
                            if (similarity < 0.65) {
                                currentPanel?.webview.postMessage({ type: 'challengeResult', success: false, text: `Verification Failed. The mathematical similarity of your explanation is too low (${(similarity * 100).toFixed(1)}%). It lacks specific references to the underlying code logic.` });
                                return;
                            }

                            // 2. Standard LLM Evaluation (Logical Check)
                            const response = await routeInference(prompt);
                            if (response.trim().toUpperCase().includes("YES")) {
                                unverifiedASTNodes.delete(uri);
                                editor.setDecorations(UnverifiedCodeBlockDecoration, []);
                                vscode.window.showInformationMessage(`Simulation Passed! The Execution Gatekeeper is now unlocked.`);
                                currentPanel?.dispose(); // Close modal
                            } else {
                                currentPanel?.webview.postMessage({ type: 'challengeResult', success: false, text: "Verification Failed. Your explanation lacked edge case awareness. Try again." });
                            }
                        } catch (e: any) {
                            currentPanel?.webview.postMessage({ type: 'challengeResult', success: false, text: `AI Error: ${e.message}`});
                        }
                        return;
                }
            },
            undefined,
            context.subscriptions
        );

        currentPanel.onDidDispose(
            () => {
                currentPanel = undefined;
            },
            null,
            context.subscriptions
        );
    }
}

function getModalHtml(codeContext: string) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Simulation Challenge</title>
    <style>
        body {
            font-family: var(--vscode-font-family);
            padding: 40px;
            color: var(--vscode-editor-foreground);
            background-color: var(--vscode-editor-background);
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            height: 100vh;
            margin: 0;
            box-sizing: border-box;
        }
        .container {
            max-width: 800px;
            width: 100%;
            background: var(--vscode-editorWidget-background);
            padding: 30px;
            border-radius: 8px;
            border: 1px solid var(--vscode-errorForeground);
            box-shadow: 0 10px 30px rgba(0,0,0,0.5);
        }
        h1 { color: var(--vscode-errorForeground); margin-top: 0; display: flex; align-items: center; gap: 10px; }
        pre { background: var(--vscode-textCodeBlock-background); padding: 15px; border-radius: 6px; overflow-x: auto; margin: 20px 0; border: 1px solid var(--vscode-widget-border);}
        textarea {
            width: 100%;
            height: 120px;
            background: var(--vscode-input-background);
            color: var(--vscode-input-foreground);
            border: 1px solid var(--vscode-input-border);
            padding: 10px;
            box-sizing: border-box;
            font-family: var(--vscode-font-family);
            font-size: 14px;
            margin-bottom: 20px;
            border-radius: 4px;
        }
        button {
            background: var(--vscode-button-background);
            color: var(--vscode-button-foreground);
            border: none;
            padding: 12px 24px;
            font-size: 16px;
            font-weight: bold;
            cursor: pointer;
            border-radius: 4px;
            width: 100%;
        }
        button:hover { background: var(--vscode-button-hoverBackground); }
        button:disabled { opacity: 0.5; cursor: not-allowed; }
        .result { margin-top: 15px; font-weight: bold; text-align: center; }
    </style>
</head>
<body>
    <div class="container">
        <h1>Execution Blocked: Simulation Challenge</h1>
        <p>You are attempting to execute an unverified block in <strong>Strict Mode</strong>. You must prove you understand the edge cases of this logic before proceeding.</p>
        
        <pre><code>${codeContext.replace(/</g, '<').replace(/>/g, '>')}</code></pre>
        
        <label style="font-weight: bold; display: block; margin-bottom: 10px; font-size: 1.1em;">
            Challenge: What happens to this component's memory or execution state if given an extreme edge case (like an empty array, negative numbers, or null targets)?
        </label>
        
        <textarea id="answer" placeholder="If the array is empty, left will be 0 and right will be -1, meaning the loop while(left <= right) will immediately bypass and return..."></textarea>
        
        <button id="submitBtn" onclick="submit()">Verify & Unlock Execution</button>
        <div id="result" class="result"></div>
    </div>

    <script>
        const vscode = acquireVsCodeApi();
        
        function submit() {
            const answer = document.getElementById('answer').value;
            if (!answer || answer.trim().length < 10) {
                const res = document.getElementById('result');
                res.innerText = "Please provide a detailed explanation.";
                res.style.color = "var(--vscode-errorForeground)";
                return;
            }
            
            const btn = document.getElementById('submitBtn');
            btn.innerText = "Evaluating...";
            btn.disabled = true;
            document.getElementById('result').innerText = "";
            
            vscode.postMessage({ type: 'submitChallenge', answer: answer });
        }

        window.addEventListener('message', event => {
            const message = event.data;
            if (message.type === 'challengeResult') {
                const btn = document.getElementById('submitBtn');
                btn.innerText = "Verify & Unlock Execution";
                btn.disabled = false;
                
                const res = document.getElementById('result');
                res.innerText = message.text;
                res.style.color = message.success ? "var(--vscode-testing-iconPassed)" : "var(--vscode-errorForeground)";
            }
        });
    </script>
</body>
</html>`;
}
