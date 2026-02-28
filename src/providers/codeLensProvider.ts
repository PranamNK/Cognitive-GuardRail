import * as vscode from 'vscode';
import { unverifiedASTNodes } from '../astTracker';

export class SocraticCodeLensProvider implements vscode.CodeLensProvider {
    
    // An event to trigger a refresh of the code lenses
    private _onDidChangeCodeLenses: vscode.EventEmitter<void> = new vscode.EventEmitter<void>();
    public readonly onDidChangeCodeLenses: vscode.Event<void> = this._onDidChangeCodeLenses.event;

    constructor() {
        // Redraw lenses when the editor changes text (e.g., when unverified blocks are added/removed)
        vscode.workspace.onDidChangeTextDocument(() => {
            this._onDidChangeCodeLenses.fire();
        });
    }

    public refresh() {
        this._onDidChangeCodeLenses.fire();
    }

    provideCodeLenses(document: vscode.TextDocument, token: vscode.CancellationToken): vscode.ProviderResult<vscode.CodeLens[]> {
        const { currentMode } = require('../ui/statusBar');
        // Only show "? Help" CodeLenses if we are in Socratic/Learning Mode
        if (currentMode !== 'Socratic') {
            return [];
        }

        const uri = document.uri.toString();
        const blocks = unverifiedASTNodes.get(uri);
        if (!blocks) return [];

        const codeLenses: vscode.CodeLens[] = [];

        for (const block of blocks) {
            // Place the CodeLens at the very start of the quarantined block
            const range = new vscode.Range(block.range.start, block.range.start);
            
            const command: vscode.Command = {
                title: "[? Help me understand this logic]",
                tooltip: "Send this Code Block to the Socratic Teacher Agent",
                command: "cognitive-guardrail.requestExplanation",
                arguments: [uri, block.id, block.text]
            };

            codeLenses.push(new vscode.CodeLens(range, command));
        }

        return codeLenses;
    }
}

let socraticProviderInstance: SocraticCodeLensProvider | null = null;

export function registerCodeLensProvider(context: vscode.ExtensionContext) {
    socraticProviderInstance = new SocraticCodeLensProvider();
    
    context.subscriptions.push(
        vscode.languages.registerCodeLensProvider(
            { scheme: 'file', language: 'typescript' },
            socraticProviderInstance
        ),
        vscode.languages.registerCodeLensProvider(
            { scheme: 'file', language: 'javascript' },
            socraticProviderInstance
        ),
        vscode.commands.registerCommand('cognitive-guardrail.requestExplanation', (uri: string, blockId: string, text: string) => {
            // Focus the Guardrail Webview and start the Socratic loop
            vscode.commands.executeCommand('cognitiveGuardrailMatrix.focus');
            
            // In a real implementation, we would pass this directly to the Webview Provider.
            // For now, we trigger a global notification to simulate the Socratic flow start
            vscode.window.showInformationMessage(`Loading Active Scaffolding for Block: ${blockId.substring(0,6)}...`);
            
            // Here we would typically instruct the TeacherAgent to generate the Mermaid diagram
            // and post it to the Webview.
        })
    );
}

// Helper to force a redraw when Mode is switched via the Status Bar
export function forceCodeLensRefresh() {
    if (socraticProviderInstance) {
        socraticProviderInstance.refresh();
    }
}
