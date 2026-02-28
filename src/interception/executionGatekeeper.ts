import * as vscode from 'vscode';
import { unverifiedASTNodes } from '../astTracker';
import { currentMode } from '../ui/statusBar';
import { showSimulationChallengeModal } from '../ui/simulationModal';

export function registerExecutionGatekeeper(context: vscode.ExtensionContext) {
    const activeDebugSession = vscode.debug.onDidStartDebugSession((session) => {
        if (!isExecutionAllowed()) {
            if (currentMode === 'Strict') {
                vscode.window.showErrorMessage('Cognitive Guardrail: Strict Mode active. You must pass the Simulation Challenge.');
                vscode.debug.stopDebugging(session);
                showSimulationChallengeModal(context);
            } else {
                vscode.window.showWarningMessage('Cognitive Guardrail: Executing with unverified code. (Productivity/Socratic Mode)');
            }
        }
    });

    const activeTask = vscode.tasks.onDidStartTask((e) => {
       if (!isExecutionAllowed() && currentMode === 'Strict') {
           vscode.window.showErrorMessage(`Cognitive Guardrail: Task execution blocked in Strict Mode.`);
           showSimulationChallengeModal(context);
       }
    });

    context.subscriptions.push(activeDebugSession, activeTask);
}

function isExecutionAllowed(): boolean {
    const editor = vscode.window.activeTextEditor;
    if (!editor) { return true; }

    const uri = editor.document.uri.toString();
    const blocks = unverifiedASTNodes.get(uri) || [];

    return blocks.length === 0;
}
