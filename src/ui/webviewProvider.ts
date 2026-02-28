import * as vscode from 'vscode';
import * as path from 'path';

export class GuardrailWebviewProvider implements vscode.WebviewViewProvider {
    public static readonly viewType = 'cognitiveGuardrailChat';

    private _view?: vscode.WebviewView;

    constructor(
        private readonly _context: vscode.ExtensionContext,
    ) { }

    public resolveWebviewView(
        webviewView: vscode.WebviewView,
        context: vscode.WebviewViewResolveContext,
        _token: vscode.CancellationToken,
    ) {
        this._view = webviewView;

        webviewView.webview.options = {
            // Allow scripts in the webview
            enableScripts: true,

            localResourceRoots: [
                this._context.extensionUri
            ]
        };

        webviewView.webview.html = this._getHtmlForWebview(webviewView.webview);

        webviewView.webview.onDidReceiveMessage(data => {
            switch (data.type) {
                case 'socraticChat':
                    {
                        const { routeInference } = require('../agents/llmRouter');
                        
                        // Grab active code block to provide real context
                        const { unverifiedASTNodes } = require('../astTracker');
                        const editor = vscode.window.activeTextEditor;
                        let codeContext = "Unknown code";
                        if (editor) {
                            const blocks = unverifiedASTNodes.get(editor.document.uri.toString());
                            if (blocks && blocks.length > 0) {
                                codeContext = blocks[0].text;
                            }
                        }

                        let prompt = "";
                        if (data.value === 'hint-request') {
                            prompt = `Act as a Socratic mentor. The user pasted this code:\n\n${codeContext}\n\nGive a thought-provoking, 2-part Socratic question designed to make the user think deeply about the logic without revealing the answer. Output in Markdown format.`;
                        } else if (data.value === 'explainLine') {
                            prompt = `Act as a senior mentor explaining logic interactively. The user wants to understand this code:\n\n${codeContext}\n\nDo NOT write a large text wall. Break the explanation into 3 to 5 highly concise steps. Output EXCLUSIVELY a raw JSON flat array of strings, where each element is one step. Example: ["Step 1", "Step 2"]. NO MARKDOWN, NO CONVERSATION.`;
                        } else if (data.value === 'generateQuiz') {
                            prompt = `Act as a Technical Interviewer. The user is trying to understand this code:\n\n${codeContext}\n\nGenerate TWO challenging multiple-choice questions. Output EXCLUSIVELY a valid JSON ARRAY. No markdown quotes. Exact structure: [{"question": "text", "options": ["A", "B", "C", "D"], "correctIndex": 0, "explanation": "Why"}]. NO CONVERSATIONAL TEXT.`;
                        } else if (data.value === 'generateScaffold') {
                            prompt = `Act as a Socratic mentor. Generate ONE fill-in-the-blank style active scaffolding question based on this code:\n\n${codeContext}\n\nOutput EXCLUSIVELY a valid JSON OBJECT format: {"question": "Question text?", "codeSnippet": "Code with '___' blank.", "validKeywords": ["kw1", "kw2"]}. NO MARKDOWN QUOTES, NO CONVERSATION.`;
                        } else if (data.value === 'flowDiagram') {
                            prompt = `Generate a Mermaid.js flowchart mapping the precise logic of this code:\n\n${codeContext}\n\nOutput ONLY valid mermaid syntax starting with 'graph TD'. Run no explanatory text before or after it, just the raw \`graph TD\` syntax block!`;
                        } else {
                            prompt = `Summarize the technical function of this code in clear Markdown bullets:\n\n${codeContext}`;
                        }

                        // We can't await easily inside switch without making the whole thing async, 
                        // but we can fire-and-forget an async IIFE
                        (async () => {
                            try {
                                let response = await routeInference(prompt);
                                // Clean up any potential markdown code blocks from the API response
                                response = response.replace(/\`\`\`json/gi, '').replace(/\`\`\`mermaid/gi, '').replace(/\`\`\`/gi, '').trim();

                                if (data.value === 'flowDiagram') {
                                    webviewView.webview.postMessage({ type: 'mermaidResponse', syntax: response, mode: data.mode });
                                } else if (data.value === 'explainLine') {
                                    try {
                                        // Attempt to extract array if the LLM leaked conversational fluff
                                        const match = response.match(/\[[\s\S]*\]/);
                                        const cleanJson = match ? match[0] : response;
                                        const steps = JSON.parse(cleanJson);
                                        webviewView.webview.postMessage({ type: 'chunkedExplanation', steps: steps, mode: data.mode });
                                    } catch (err) {
                                        webviewView.webview.postMessage({ type: 'chatResponse', text: `Error parsing steps JSON: ${response}`, mode: data.mode });
                                    }
                                } else if (data.value === 'generateQuiz') {
                                    try {
                                        // Attempt to extract array if the LLM leaked conversational fluff
                                        const match = response.match(/\[[\s\S]*\]/);
                                        const cleanJson = match ? match[0] : response;
                                        const quiz = JSON.parse(cleanJson);
                                        webviewView.webview.postMessage({ type: 'quizData', quizArray: quiz, mode: data.mode });
                                    } catch (err) {
                                        webviewView.webview.postMessage({ type: 'chatResponse', text: `Error parsing quiz JSON: ${response}`, mode: data.mode });
                                    }
                                } else if (data.value === 'generateScaffold') {
                                    try {
                                        // Attempt to extract object if the LLM leaked conversational fluff
                                        const match = response.match(/\{[\s\S]*\}/);
                                        const cleanJson = match ? match[0] : response;
                                        const scaffold = JSON.parse(cleanJson);
                                        webviewView.webview.postMessage({ type: 'scaffoldData', data: scaffold, mode: data.mode });
                                    } catch (err) {
                                        webviewView.webview.postMessage({ type: 'chatResponse', text: `Error parsing scaffold JSON: ${response}`, mode: data.mode });
                                    }
                                } else {
                                    webviewView.webview.postMessage({ type: 'chatResponse', text: response, mode: data.mode });
                                }
                            } catch (e: any) {
                                webviewView.webview.postMessage({ type: 'chatResponse', text: `Error connecting to AI: ${e.message}`, mode: data.mode });
                            }
                        })();
                        break;
                    }
                case 'launchSimulationModal':
                    {
                        const { showSimulationChallengeModal } = require('./simulationModal');
                        // Execute the modal challenge explicitly 
                        showSimulationChallengeModal(this._context);
                        break;
                    }
                case 'toggleDecorations':
                    {
                        vscode.commands.executeCommand('cognitive-guardrail.toggleStrictDecorations');
                        break;
                    }
                case 'markVerified':
                    {
                        const { markCurrentBlockVerified } = require('../astTracker');
                        markCurrentBlockVerified();
                        break;
                    }
                case 'switchModeExternally':
                    {
                        const { updateStatusBar } = require('./statusBar');
                        updateStatusBar(data.mode);
                        this.setMode(data.mode);
                        break;
                    }
            }
        });
    }

    public setMode(mode: string) {
        if (this._view) {
            this._view.webview.postMessage({ type: 'updateMode', mode: mode });
        }
    }

    public refresh() {
        if (this._view) {
            this._view.webview.html = this._getHtmlForWebview(this._view.webview);
        }
    }

    private _getHtmlForWebview(webview: vscode.Webview) {
        // Calculate unverified block count dynamically if active text editor exists
        let unverifiedCount = 0;
        const editor = vscode.window.activeTextEditor;
        if (editor) {
            const { unverifiedASTNodes } = require('../astTracker');
            const blocks = unverifiedASTNodes.get(editor.document.uri.toString());
            if (blocks) unverifiedCount = blocks.length;
        }
        
        // Fetch current active mode
        const { currentMode } = require('./statusBar');
        const isSocratic = currentMode === 'Socratic' ? 'active' : '';
        const isProductivity = currentMode === 'Productivity' ? 'active' : '';
        const isStrict = currentMode === 'Strict' ? 'active' : '';

        const productivityWarningHtml = unverifiedCount > 0 
            ? `<div style="padding: 10px; background: var(--vscode-editorWarning-background); color: var(--vscode-editorWarning-foreground); border-radius: 4px; margin-bottom: 10px;">
                <strong>${unverifiedCount} Unverified Code Block(s) Detected!</strong><br/>
                Your understanding has not been verified. Code flagged for review later. Execution permitted.
               </div>`
            : `<p>All active logic is verified or no complex logic detected! You're good to go.</p>`;

        return `<!DOCTYPE html>
            <html lang="en">
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <title>Cognitive Guardrail</title>
                <script src="https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js"></script>
                <script src="https://cdn.jsdelivr.net/npm/marked/marked.min.js"></script>
                <script>mermaid.initialize({startOnLoad:false, theme: 'dark'});</script>
                <style>
                    body { font-family: var(--vscode-font-family); padding: 15px; color: var(--vscode-editor-foreground); }
                    .header { font-size: 1.4em; font-weight: bold; margin-bottom: 5px; }
                    .subtitle { font-size: 0.9em; opacity: 0.8; margin-bottom: 20px; }
                    
                    .card { background: var(--vscode-editor-background); padding: 15px; border-radius: 6px; margin-bottom: 15px; border: 1px solid var(--vscode-widget-border); box-shadow: 0 4px 6px rgba(0,0,0,0.1); }
                    .card h3 { margin-top: 0; padding-bottom: 5px; border-bottom: 1px solid var(--vscode-widget-border); font-size: 1.1em; color: var(--vscode-textLink-foreground); }
                    
                    button { background: var(--vscode-button-background); color: var(--vscode-button-foreground); border: none; padding: 8px 12px; width: 100%; border-radius: 4px; cursor: pointer; margin-top: 10px; font-weight: bold; }
                    button:hover { background: var(--vscode-button-hoverBackground); }
                    button.secondary { background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
                    button.secondary:hover { background: var(--vscode-button-secondaryHoverBackground); }

                    input[type="radio"], input[type="text"], textarea { background: var(--vscode-input-background); color: var(--vscode-input-foreground); border: 1px solid var(--vscode-input-border); padding: 8px; width: 100%; box-sizing: border-box; margin-top: 5px; border-radius: 4px;}
                    
                    /* Mode Containers */
                    .mode-section { display: none; }
                    .mode-section.active { display: block; }
                    
                    /* Matrix Stats */
                    .stat-row { display: flex; justify-content: space-between; margin-bottom: 8px; }
                    .stat-label { opacity: 0.8; }
                    .stat-value { font-weight: bold; color: var(--vscode-terminal-ansiGreen); }
                    
                    ul { padding-left: 20px; margin: 10px 0; }
                    li { margin-bottom: 5px; }
                    .tag { display: inline-block; padding: 2px 6px; background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); border-radius: 12px; font-size: 0.8em; margin-right: 5px;}
                </style>
            </head>
            <body>
                <div class="header">Cognitive Guardrail</div>
                
                <!-- MODE SWITCHER -->
                <div style="margin-bottom: 20px; display: flex; align-items: center; margin-top: 10px;">
                    <label for="mode-select" style="margin-right: 10px; font-weight: bold; opacity: 0.9;">Current Mode:</label>
                    <select id="mode-select" style="padding: 6px; background: var(--vscode-dropdown-background); color: var(--vscode-dropdown-foreground); border: 1px solid var(--vscode-dropdown-border); border-radius: 4px; outline: none; flex-grow: 1; font-weight: bold; cursor: pointer;" onchange="switchMode(this.value)">
                        <option value="Productivity" ${currentMode === 'Productivity' ? 'selected' : ''}>Productivity</option>
                        <option value="Socratic" ${currentMode === 'Socratic' ? 'selected' : ''}>Learning / Socratic</option>
                        <option value="Strict" ${currentMode === 'Strict' ? 'selected' : ''}>Gatekeeper / Strict</option>
                    </select>
                </div>
                
                <!-- UNDERSTANDING MATRIX (Always visible at top) -->
                <div class="card">
                    <h3>Understanding Matrix</h3>
                    <div class="stat-row"><span class="stat-label">Comprehension Score:</span><span class="stat-value">85%</span></div>
                    <div class="stat-row"><span class="stat-label">Confidence:</span><span class="stat-value" style="color: var(--vscode-terminal-ansiYellow)">Medium</span></div>
                    <div>
                        <div class="stat-label" style="margin-top: 10px; margin-bottom:5px;">Concept Mastery:</div>
                        <span class="tag">Loops</span> <span class="tag">APIs</span> <span class="tag" style="background:var(--vscode-testing-iconFailed);">Recursion</span>
                    </div>
                </div>

                <!-- LEARNING MODE UI -->
                <div id="mode-socratic" class="mode-section ${isSocratic}">
                    <div class="card">
                        <h3>Learning Mode</h3>
                        <p><strong>Goal:</strong> Teach while coding.</p>
                        <ul>
                            <li>Step-by-step logic explanation</li>
                            <li>Concept detection: <em>Analyzing...</em></li>
                            <li>Visual flow diagram <span id="diagram-status" class="tag">Ready</span></li>
                        </ul>
                        
                        <!-- Socratic Options Menu -->
                        <div id="socratic-options">
                            <button class="secondary" id="btn-explain" onclick="sendMessage('explainLine')">Help me understand this logic</button>
                            <button class="secondary" id="btn-flow" onclick="sendMessage('flowDiagram')">Generate Flow Diagram</button>
                            <button id="btn-hint" onclick="requestHint('socratic')">Request Socratic Hint</button>

                            <h4 style="margin-top: 20px; border-bottom: 1px solid var(--vscode-widget-border); padding-bottom: 5px;">Verify Your Understanding</h4>
                            <button class="secondary" id="btn-quiz" onclick="sendMessage('generateQuiz')">Test My Knowledge (Quiz)</button>
                            <button class="secondary" id="btn-scaffold" onclick="startScaffolding()">Start Active Scaffolding</button>
                        </div>
                        
                        <div id="chat-socratic" style="margin-top: 10px; font-style: italic; color: var(--vscode-descriptionForeground);"></div>
                        <div id="mermaid-container" class="mermaid" style="margin-top: 15px; padding: 10px; background: var(--vscode-editor-background); border: 1px solid var(--vscode-widget-border); border-radius: 4px; display: none;"></div>
                        
                        <button class="secondary" id="btn-reset-socratic" onclick="resetSocratic()" style="display: none; margin-top: 15px; background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground);">Back to Options</button>
                        
                        <!-- Active Scaffolding Container -->
                        <div id="scaffold-container" style="display: none; margin-top: 15px; border-top: 1px solid var(--vscode-widget-border); padding-top: 10px;">
                            <p id="scaffold-question"><strong>Active Scaffolding:</strong> ...</p>
                            <pre style="background: var(--vscode-textCodeBlock-background); padding: 10px; border-radius: 4px; overflow-x: auto;"><code id="scaffold-code"></code></pre>
                            <input type="text" id="scaffold-input" placeholder="Type your answer...">
                            <button onclick="checkScaffold()">Submit Answer</button>
                            <div id="scaffold-result" style="margin-top: 5px; font-weight: bold;"></div>
                        </div>

                        <!-- Chunked Explanation Container -->
                        <div id="chunk-container" style="display: none; margin-top: 15px; border-top: 1px solid var(--vscode-widget-border); padding-top: 10px;">
                            <div id="chunk-text" style="font-size: 1.1em; line-height: 1.5; margin-bottom: 15px;"></div>
                            <div style="display: flex; justify-content: space-between; align-items: center;">
                                <span id="chunk-progress" style="opacity: 0.7; font-size: 0.9em;"></span>
                                <button id="btn-next-chunk" class="secondary" style="width: auto; margin-top: 0; padding: 6px 16px;" onclick="renderNextChunk()">Next ➔</button>
                            </div>
                        </div>

                        <!-- Quiz Container -->
                        <div id="quiz-container" style="display: none; margin-top: 15px; border-top: 1px solid var(--vscode-widget-border); padding-top: 10px;">
                            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
                                <span id="quiz-progress" style="opacity: 0.7; font-weight: bold;"></span>
                            </div>
                            <div id="quiz-question" style="font-weight: bold; margin-bottom: 10px; font-size: 1.1em;"></div>
                            <div id="quiz-options"></div>
                            <button id="btn-submit-quiz" onclick="submitQuiz()" style="margin-top: 15px;">Submit Answer</button>
                            <div id="quiz-feedback" style="margin-top: 10px; font-size: 1.05em; display: none; padding: 10px; background: var(--vscode-editor-inactiveSelectionBackground); border-radius: 4px;"></div>
                            <button id="btn-next-quiz" class="secondary" style="display: none; margin-top: 10px;" onclick="renderNextQuiz()">Next Question ➔</button>
                        </div>
                    </div>
                </div>

                <!-- PRODUCTIVITY MODE UI -->
                <div id="mode-productivity" class="mode-section ${isProductivity}">
                    <div class="card">
                        <h3>Productivity Mode</h3>
                        <p><strong>Goal:</strong> Speed-first, maintain awareness.</p>
                        ${productivityWarningHtml}
                        <button class="secondary" onclick="sendMessage('quickSummary')">One-click explanation</button>
                        <button onclick="requestHint('productivity')">Suggest concepts to review later</button>
                        <div id="chat-productivity" style="margin-top: 10px; font-style: italic; color: var(--vscode-descriptionForeground);"></div>
                    </div>
                </div>

                <!-- STRICT MODE UI -->
                <div id="mode-strict" class="mode-section ${isStrict}">
                    <div class="card">
                        <h3>Strict Mode</h3>
                        <p><strong>Goal:</strong> Enforce real understanding before execution.</p>
                        <p style="color: var(--vscode-errorForeground); font-weight: bold;">Execution is blocked.</p>
                        
                        <div style="margin-top: 15px;">
                            <p>To unlock Execution and Debugging, you must pass the <strong>Simulation Challenge</strong>.</p>
                        </div>
                        
                        <button id="strict-launch-btn" style="background: var(--vscode-errorForeground); color: white;" onclick="vscode.postMessage({ type: 'launchSimulationModal' })">Launch Gatekeeper Challenge</button>
                    </div>
                </div>

                <script>
                    const vscode = acquireVsCodeApi();

                    let currentExplanationSteps = [];
                    let currentStepIndex = 0;
                    
                    let currentQuizArray = [];
                    let currentQuizIndex = 0;
                    
                    let currentScaffoldData = null;

                    // Listen for mode change and AI responses from extension.ts
                    window.addEventListener('message', event => {
                        const message = event.data;
                        if (message.type === 'updateMode') {
                            setMode(message.mode);
                        } else if (message.type === 'chatResponse') {
                            document.getElementById('chat-' + message.mode).innerHTML = "<b>Agent:</b><br/>" + marked.parse(message.text);
                        } else if (message.type === 'chunkedExplanation') {
                            document.getElementById('chat-' + message.mode).style.display = 'none';
                            currentExplanationSteps = message.steps;
                            currentStepIndex = 0;
                            document.getElementById('chunk-container').style.display = 'block';
                            renderNextChunk();
                        } else if (message.type === 'quizData') {
                            document.getElementById('chat-' + message.mode).style.display = 'none';
                            currentQuizArray = message.quizArray;
                            currentQuizIndex = 0;
                            renderQuiz();
                        } else if (message.type === 'scaffoldData') {
                            document.getElementById('chat-' + message.mode).style.display = 'none';
                            currentScaffoldData = message.data;
                            renderScaffold();
                        } else if (message.type === 'mermaidResponse') {
                            const statusTag = document.getElementById('diagram-status');
                            if (statusTag) statusTag.innerText = "Rendered";
                            
                            const container = document.getElementById('mermaid-container');
                            container.style.display = 'block';
                            container.innerHTML = '<div class="mermaid">' + message.syntax + '</div>';
                            container.removeAttribute('data-processed'); // Force re-render
                            mermaid.run({ nodes: container.querySelectorAll('.mermaid') }).catch(e => console.error(e));
                        }
                    });

                    function setMode(mode) {
                        // Hide all
                        document.querySelectorAll('.mode-section').forEach(el => el.classList.remove('active'));
                        
                        // Default to productivity formatting
                        let modeId = 'productivity';
                        if (mode === 'Socratic' || mode === 'Learning') {
                            modeId = 'socratic';
                            document.getElementById('mode-select').value = 'Socratic';
                        } else if (mode === 'Strict') {
                            modeId = 'strict';
                            document.getElementById('mode-select').value = 'Strict';
                        } else {
                            document.getElementById('mode-select').value = 'Productivity';
                        }
                        
                        document.getElementById('mode-' + modeId).classList.add('active');
                    }
                    
                    function switchMode(mode) {
                        vscode.postMessage({ type: 'switchModeExternally', mode: mode });
                    }

                    function requestHint(mode) {
                        document.getElementById('chat-' + mode).innerText = "Agent: Thinking...";
                        document.getElementById('chat-' + mode).style.display = 'block';
                        vscode.postMessage({ type: 'socraticChat', value: 'hint-request', mode: mode });
                        
                        if (mode === 'socratic') {
                            hideSocraticButtons();
                        }
                    }

                    function hideSocraticButtons() {
                        document.getElementById('socratic-options').style.display = 'none';
                        document.getElementById('btn-reset-socratic').style.display = 'block';
                    }

                    function resetSocratic() {
                        document.getElementById('scaffold-container').style.display = 'none';
                        document.getElementById('mermaid-container').style.display = 'none';
                        document.getElementById('chunk-container').style.display = 'none';
                        document.getElementById('quiz-container').style.display = 'none';
                        
                        document.getElementById('chat-socratic').style.display = 'none';
                        document.getElementById('chat-socratic').innerText = '';
                        document.getElementById('scaffold-result').innerText = '';
                        document.getElementById('scaffold-input').value = '';
                        
                        document.getElementById('socratic-options').style.display = 'block';
                        
                        document.getElementById('btn-reset-socratic').style.display = 'none';
                    }

                    function startScaffolding() {
                        sendMessage('generateScaffold');
                    }

                    function renderScaffold() {
                        document.getElementById('scaffold-container').style.display = 'block';
                        document.getElementById('scaffold-question').innerHTML = "<strong>Active Scaffolding:</strong> " + currentScaffoldData.question;
                        document.getElementById('scaffold-code').innerText = currentScaffoldData.codeSnippet;
                        document.getElementById('scaffold-input').value = "";
                        document.getElementById('scaffold-result').innerText = "";
                        hideSocraticButtons();
                    }

                    function checkScaffold() {
                        const input = document.getElementById('scaffold-input').value.toLowerCase();
                        const resultDiv = document.getElementById('scaffold-result');
                        
                        // Check if input matches any valid keywords
                        const valid = currentScaffoldData.validKeywords.some(kw => input.includes(kw.toLowerCase()));
                        
                        if (valid) {
                            resultDiv.innerText = "Correct! You nailed it.";
                            resultDiv.style.color = "var(--vscode-terminal-ansiGreen)";
                            vscode.postMessage({ type: 'markVerified' });
                        } else {
                            resultDiv.innerText = "Incorrect. Try looking closer at the logic.";
                            resultDiv.style.color = "var(--vscode-errorForeground)";
                        }
                    }

                    function renderNextChunk() {
                        if (currentStepIndex < currentExplanationSteps.length) {
                            document.getElementById('chunk-text').innerHTML = marked.parse(currentExplanationSteps[currentStepIndex]);
                            currentStepIndex++;
                            document.getElementById('chunk-progress').innerText = \`Step \${currentStepIndex} of \${currentExplanationSteps.length}\`;
                            
                            if (currentStepIndex >= currentExplanationSteps.length) {
                                document.getElementById('btn-next-chunk').style.display = 'none';
                            } else {
                                document.getElementById('btn-next-chunk').style.display = 'block';
                                document.getElementById('btn-next-chunk').innerText = 'Next Step ➔';
                            }
                        }
                    }

                    function renderQuiz() {
                        document.getElementById('quiz-container').style.display = 'block';
                        const currentQuiz = currentQuizArray[currentQuizIndex];
                        
                        document.getElementById('quiz-progress').innerText = \`Question \${currentQuizIndex + 1} of \${currentQuizArray.length}\`;
                        document.getElementById('quiz-question').innerHTML = marked.parse(currentQuiz.question);
                        
                        let optionsHtml = '';
                        currentQuiz.options.forEach((opt, idx) => {
                            optionsHtml += \`<label style="display: flex; align-items: flex-start; text-align: left; margin-bottom: 12px; cursor: pointer; padding: 8px; border-radius: 4px; border: 1px solid var(--vscode-widget-border); background: var(--vscode-editor-background);">
                                <input type="radio" name="quiz-option" value="\${idx}" style="margin-top: 4px; margin-right: 10px; flex-shrink: 0; width: auto;"> 
                                <span style="line-height: 1.4;">\${opt}</span>
                            </label>\`;
                        });
                        document.getElementById('quiz-options').innerHTML = optionsHtml;
                        
                        document.getElementById('quiz-feedback').style.display = 'none';
                        document.getElementById('btn-submit-quiz').style.display = 'block';
                        document.getElementById('btn-submit-quiz').innerText = 'Submit Answer';
                        document.getElementById('btn-next-quiz').style.display = 'none';
                        
                        hideSocraticButtons();
                    }

                    function submitQuiz() {
                        const selected = document.querySelector('input[name="quiz-option"]:checked');
                        const feedbackDiv = document.getElementById('quiz-feedback');
                        feedbackDiv.style.display = 'block';
                        
                        if (!selected) {
                            feedbackDiv.innerText = "Please select an answer!";
                            feedbackDiv.style.color = "var(--vscode-editorWarning-foreground)";
                            return;
                        }
                        
                        const selectedIdx = parseInt(selected.value);
                        document.getElementById('btn-submit-quiz').style.display = 'none';
                        
                        const currentQuiz = currentQuizArray[currentQuizIndex];
                        
                        if (selectedIdx === currentQuiz.correctIndex) {
                            feedbackDiv.innerHTML = \`<span style="color: var(--vscode-terminal-ansiGreen)">✅ Correct!</span><br/><br/>\` + marked.parse(currentQuiz.explanation);
                            
                            if (currentQuizIndex === currentQuizArray.length - 1) {
                                vscode.postMessage({ type: 'markVerified' });
                            } else {
                                document.getElementById('btn-next-quiz').style.display = 'inline-block';
                            }
                        } else {
                            feedbackDiv.innerHTML = \`<span style="color: var(--vscode-errorForeground)">❌ Incorrect.</span><br/><br/>\` + marked.parse(currentQuiz.explanation);
                            document.getElementById('btn-submit-quiz').style.display = 'block';
                            document.getElementById('btn-submit-quiz').innerText = 'Try Again';
                        }
                    }

                    function renderNextQuiz() {
                        currentQuizIndex++;
                        if (currentQuizIndex < currentQuizArray.length) {
                            renderQuiz();
                        }
                    }

                    function sendMessage(action) {
                        const mode = document.querySelector('.mode-section.active').id.replace('mode-', '');
                        document.getElementById('chat-' + mode).innerText = "Agent: Thinking...";
                        document.getElementById('chat-' + mode).style.display = 'block';
                        vscode.postMessage({ type: 'socraticChat', value: action, mode: mode });
                        
                        if (mode === 'socratic') {
                            hideSocraticButtons();
                        }
                    }
                </script>
            </body>
            </html>`;
    }
}
