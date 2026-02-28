import * as vscode from 'vscode';
import { forceCodeLensRefresh } from '../providers/codeLensProvider';
import { updateDecorationsForCurrentMode, showStrictDecorations } from '../astTracker';

let statusBarItem: vscode.StatusBarItem;
let toggleVisibilityItem: vscode.StatusBarItem;
let knowledgeDebtTimer: NodeJS.Timeout | null = null;
let currentDebtMinutes: number = 0;

export let currentMode: 'Socratic' | 'Productivity' | 'Strict' = 'Productivity';

export function registerStatusBar(context: vscode.ExtensionContext) {
    statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    statusBarItem.command = 'cognitive-guardrail.switchMode';
    
    // Initial state
    updateStatusBar('Productivity');
    
    statusBarItem.show();
    context.subscriptions.push(statusBarItem);

    toggleVisibilityItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 99);
    toggleVisibilityItem.command = 'cognitive-guardrail.toggleStrictDecorations';
    updateToggleVisibilityIcon();
    toggleVisibilityItem.show();
    context.subscriptions.push(toggleVisibilityItem);

    // Make sure we update decorations when the user switches tabs
    vscode.window.onDidChangeActiveTextEditor((editor) => {
        if (editor) {
            updateDecorationsForCurrentMode(editor);
        }
    });

    // Start checking for Knowledge Debt every minute
    knowledgeDebtTimer = setInterval(() => {
        checkKnowledgeDebt();
    }, 60000); // 1 minute
}

function checkKnowledgeDebt() {
    // In a real implementation we would sum up the time since all Unverified Blocks were pasted.
    // For this prototype, we simulate accumulating debt strictly while in Productivity Mode.
    if (currentMode === 'Productivity') {
        currentDebtMinutes++;
        
        // After simulating 2 hours of debt (e.g., arbitrarily hitting 120 minutes, shortened to 2 minutes for testing)
        // Let's set the threshold to 2 minutes so the user can actually see it during the demo
        if (currentDebtMinutes >= 2) { 
            statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
            statusBarItem.text = `$(warning) Guardrail: High Knowledge Debt!`;
            statusBarItem.tooltip = `You've accumulated significant unverified code. Please switch to Socratic or Strict mode to clear your debt.`;
        }
    } else {
        // Clearing debt when in other modes
        currentDebtMinutes = 0;
        statusBarItem.backgroundColor = undefined;
    }
}

export function updateStatusBar(mode: 'Socratic' | 'Productivity' | 'Strict') {
    currentMode = mode;
    let icon = '$(shield)';
    let tooltip = '';

    switch (mode) {
        case 'Socratic':
            icon = '$(lightbulb)';
            tooltip = 'Cognitive Guardrail: Socratic Mentoring Active';
            break;
        case 'Strict':
            icon = '$(lock)';
            tooltip = 'Cognitive Guardrail: Strict Gatekeeping Active';
            break;
        case 'Productivity':
        default:
             icon = '$(shield)';
             tooltip = 'Cognitive Guardrail: Productivity Mode (Silent Observing)';
             break;
    }

    statusBarItem.text = `${icon} Guardrail: ${mode}`;
    statusBarItem.tooltip = tooltip;
    
    // Reset background color in case it was pulsing yellow from debt
    if (mode !== 'Productivity' || currentDebtMinutes < 2) {
        statusBarItem.backgroundColor = undefined;
    }
    
    // Force VS Code to re-evaluate whether Code Lenses should be shown based on the new mode
    forceCodeLensRefresh();
    
    // Force the current editor to swap its red quarantine lines for yellow ghost lines (or vice-versa)
    if (vscode.window.activeTextEditor) {
        updateDecorationsForCurrentMode(vscode.window.activeTextEditor);
    }
}

export function updateToggleVisibilityIcon() {
    if (!toggleVisibilityItem) return;
    if (showStrictDecorations) {
        toggleVisibilityItem.text = '$(eye) Highlights: ON';
        toggleVisibilityItem.tooltip = 'Click to hide the unverified code lines';
    } else {
        toggleVisibilityItem.text = '$(eye-closed) Highlights: OFF';
        toggleVisibilityItem.tooltip = 'Click to show the unverified code lines';
    }
}
