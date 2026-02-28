import * as vscode from 'vscode';
import * as dotenv from 'dotenv';
import * as path from 'path';


const envPath = path.resolve(__dirname, '..', '.env');
dotenv.config({ path: envPath });

import { initializeASTTracker } from './astTracker';
import { KnowledgeLedger } from './database/ledger';
import { registerExecutionGatekeeper } from './interception/executionGatekeeper';
import { MatrixStore } from './matrix/matrixStore';
import { MatrixProvider } from './matrix/treeViewProvider';
import { updateVerifiedDecorations } from './matrix/matrixDecorations';
import { startMcpServer } from './agents/mcpServer';
import { exportMasteryTranscript } from './ui/transcriptExporter';
import { registerStatusBar, updateStatusBar } from './ui/statusBar';
import { GuardrailWebviewProvider } from './ui/webviewProvider';
import { registerHoverProvider } from './providers/hoverProvider';
import { registerCodeLensProvider } from './providers/codeLensProvider';

export function activate(context: vscode.ExtensionContext) {

    vscode.window.showInformationMessage('Cognitive Guardrail extension activated successfully!');

    const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (!workspaceRoot) {
        vscode.window.showErrorMessage('Cognitive Guardrail: No workspace folder open.');
        return; // Activation only makes sense in a workspace for now.
    }

    // Initialize state
    const matrixStore = new MatrixStore(workspaceRoot);
    const matrixProvider = new MatrixProvider(matrixStore);
    
    // Initialize DB Ledger
    const db = new KnowledgeLedger(context);
    
    // Register UI Components
    registerStatusBar(context);
    registerHoverProvider(context);
    registerCodeLensProvider(context);
    vscode.window.registerTreeDataProvider('cognitiveGuardrailMatrix', matrixProvider);
    
    const webviewProvider = new GuardrailWebviewProvider(context);
    vscode.window.registerWebviewViewProvider(GuardrailWebviewProvider.viewType, webviewProvider);

	// Register interception engines
    const astTracker = require('./astTracker');
	astTracker.initializeASTTracker(context, db);
    astTracker.setWebviewProviderForTracker(webviewProvider);
	registerExecutionGatekeeper(context);

    // Decorate active editors
    vscode.window.onDidChangeActiveTextEditor(editor => {
        if (editor) {
             updateVerifiedDecorations(editor, matrixStore);
        }
    }, null, context.subscriptions);

    // Start MCP Server
    startMcpServer().catch(console.error);

	const disposable = vscode.commands.registerCommand('cognitive-guardrail.helloWorld', () => {
		vscode.window.showInformationMessage('Cognitive Guardrail Active: Execute with caution.');
	});

    const exportDisposable = vscode.commands.registerCommand('cognitive-guardrail.exportTranscript', () => {
        exportMasteryTranscript(matrixStore);
    });

    const switchModeDisposable = vscode.commands.registerCommand('cognitive-guardrail.switchMode', async () => {
        const modes = ['Productivity', 'Socratic', 'Strict'];
        const selected = await vscode.window.showQuickPick(modes, {
            placeHolder: 'Select Cognitive Guardrail Mode'
        });
        if (selected) {
            updateStatusBar(selected as any);
            webviewProvider.setMode(selected);
            vscode.window.showInformationMessage(`Cognitive Guardrail mode set to: ${selected}`);
        }
    });

    const toggleDecorationsDisposable = vscode.commands.registerCommand('cognitive-guardrail.toggleStrictDecorations', () => {
        const { toggleStrictDecorations } = require('./astTracker');
        const { updateToggleVisibilityIcon } = require('./ui/statusBar');
        toggleStrictDecorations();
        updateToggleVisibilityIcon();
    });

	context.subscriptions.push(disposable, exportDisposable, switchModeDisposable, toggleDecorationsDisposable);
}

export function deactivate() {}
