import * as vscode from "vscode";
const Parser = require("web-tree-sitter");
import * as crypto from "crypto";
import { KnowledgeLedger } from "./database/ledger";

// We need a reference to the provider to trigger UI refreshes
let webviewProviderRef: any = null;

export function setWebviewProviderForTracker(provider: any) {
    webviewProviderRef = provider;
}

export interface ASTBlock {
  id: string; // Unique hash
  type: string; // e.g., 'function_declaration', 'class_declaration'
  text: string;
  range: vscode.Range;
  score: number;
}

export const unverifiedASTNodes = new Map<string, ASTBlock[]>();
export const verifiedASTNodes = new Map<string, ASTBlock[]>();

export let showStrictDecorations = true;

export function toggleStrictDecorations() {
  showStrictDecorations = !showStrictDecorations;
  const editor = vscode.window.activeTextEditor;
  if (editor) {
    updateDecorationsForCurrentMode(editor);
  }
}


export const UnverifiedCodeBlockDecoration =
  vscode.window.createTextEditorDecorationType({
    backgroundColor: "rgba(255, 0, 0, 0.05)", // Extremely faint background
    isWholeLine: true,
    borderWidth: "0 0 0 3px", // Solid left border to outline the block
    borderColor: "rgba(255, 0, 0, 0.7)",
    borderStyle: "solid",
    overviewRulerColor: "rgba(255, 0, 0, 0.7)",
    overviewRulerLane: vscode.OverviewRulerLane.Right,
    after: {
      contentText: " 🚨 Unverified. Modal Challenge Required.",
      color: "rgba(255, 0, 0, 0.6)",
      fontStyle: "italic",
    },
  });

export const VerifiedCodeBlockDecoration =
  vscode.window.createTextEditorDecorationType({
    backgroundColor: "rgba(0, 255, 0, 0.05)", // Extremely faint green
    isWholeLine: true,
    borderWidth: "0 0 0 3px", // Solid left border to outline the block
    borderColor: "rgba(0, 255, 0, 0.7)",
    borderStyle: "solid",
    overviewRulerColor: "rgba(0, 255, 0, 0.7)",
    overviewRulerLane: vscode.OverviewRulerLane.Right,
    after: {
      contentText: " ✅ Verified logic.",
      color: "rgba(0, 255, 0, 0.8)",
      fontStyle: "italic",
    },
  });

// Used specifically for Ghost/Productivity mode
export const GhostGutterDecoration =
  vscode.window.createTextEditorDecorationType({
    isWholeLine: true,
    backgroundColor: "rgba(255, 255, 0, 0.05)", // Very faint yellow
    overviewRulerColor: "yellow",
    overviewRulerLane: vscode.OverviewRulerLane.Right,
  });

let parserTs: any = null;
let parserJava: any = null;
let ledger: KnowledgeLedger | null = null;

export async function initializeASTTracker(
  context: vscode.ExtensionContext,
  db: KnowledgeLedger,
) {
  ledger = db;
  try {
    await Parser.init();
    
    // Load TypeScript/JavaScript Parser
    parserTs = new Parser();
    const wasmTsBase = vscode.Uri.joinPath(context.extensionUri, "node_modules", "tree-sitter-wasms", "out");
    const LangTs = await Parser.Language.load(vscode.Uri.joinPath(wasmTsBase, "tree-sitter-typescript.wasm").fsPath);
    parserTs.setLanguage(LangTs);

    // Load Java Parser
    parserJava = new Parser();
    const LangJava = await Parser.Language.load(vscode.Uri.joinPath(wasmTsBase, "tree-sitter-java.wasm").fsPath);
    parserJava.setLanguage(LangJava);

    vscode.window.showInformationMessage(
      "AST Parser initialized successfully.",
    );
  } catch (e: any) {
    console.error("Failed to initialize tree-sitter:", e);
    vscode.window.showErrorMessage(`Failed to load AST Parser: ${e.message}`);
  }

  // Replace the old heuristic with the AST parser logic
  vscode.workspace.onDidChangeTextDocument(async (event) => {
    if ((!parserTs && !parserJava) || !ledger) return;

    const editor = vscode.window.activeTextEditor;
    if (!editor || event.document !== editor.document) return;

    const uri = event.document.uri.toString();
    const existingBlocks = unverifiedASTNodes.get(uri) || [];

    // Ensure we only process large meaningful changes to avoid stuttering on every keypress
    // Specifically look for bulk inserts (pastes) or large refactors
    // BUT always process if we currently have unverified blocks open on this file so we can clear them when deleted
    const isBulk = event.contentChanges.some(
      (change) => change.text.length > 20 || change.text.split("\n").length > 2,
    );
    if (!isBulk && existingBlocks.length === 0) return;

    const code = event.document.getText();
    const ext = uri.split('.').pop()?.toLowerCase();
    
    let activeParser = parserTs; // Default to TS/JS
    if (ext === 'java') activeParser = parserJava;

    const tree = activeParser.parse(code);

    const newUnverifiedBlocks: ASTBlock[] = [];

    // Simple traversal to find Function or Class declarations that were just added
    // In a true robust system, we would diff the previous AST with the new AST
    const traverse = async (node: any) => {
      // Support JS, TS, and Java node types
      if (
        node.type === "function_declaration" ||
        node.type === "class_declaration" ||
        node.type === "method_declaration" || // Java methods
        node.type === "arrow_function"
      ) {
        const nodeText = node.text;
        // Only flag if it's substantial logic (lowered to 20 for testing)
        if (nodeText.length > 20) {
          const hash = crypto
            .createHash("sha256")
            .update(nodeText)
            .digest("hex");
          // Check if we ALREADY verified this AST structure in our DB Ledger
          const isVerified = await ledger!.checkVerification(uri, hash);

          if (!isVerified) {
            const range = new vscode.Range(
              new vscode.Position(
                node.startPosition.row,
                node.startPosition.column,
              ),
              new vscode.Position(
                node.endPosition.row,
                node.endPosition.column,
              ),
            );

            newUnverifiedBlocks.push({
              id: hash,
              type: node.type,
              text: nodeText,
              range: range,
              score: 5, // Default mock complexity for now
            });
          }
        }
      }
      for (let i = 0; i < node.childCount; i++) {
        await traverse(node.child(i)!);
      }
    };

    await traverse(tree.rootNode);

    unverifiedASTNodes.set(uri, newUnverifiedBlocks);

    // If the count of blocks changed, tell the Webview to refresh its UI
    if (existingBlocks.length !== newUnverifiedBlocks.length && webviewProviderRef) {
         webviewProviderRef.refresh();
    }

    const { currentMode } = require('./ui/statusBar');

    // Render the appropriate decoration based on the current mode
    const decorationToUse =
      currentMode === "Productivity"
        ? GhostGutterDecoration
        : UnverifiedCodeBlockDecoration;

    const rangesToDecorate = showStrictDecorations ? newUnverifiedBlocks.map((b) => b.range) : [];

    editor.setDecorations(decorationToUse, rangesToDecorate);

    // Render verified decorations
    const vBlocks = verifiedASTNodes.get(uri) || [];
    editor.setDecorations(VerifiedCodeBlockDecoration, vBlocks.map(b => b.range));

    // Clear the OTHER decoration to prevent overlapping styles
    const decorationToClear =
      currentMode === "Productivity"
        ? UnverifiedCodeBlockDecoration
        : GhostGutterDecoration;
    editor.setDecorations(decorationToClear, []);
  });
}

// Ensure decorations swap immediately if the user switches modes while a file is open
export function updateDecorationsForCurrentMode(editor: vscode.TextEditor) {
  const uri = editor.document.uri.toString();
  const blocks = unverifiedASTNodes.get(uri);
  const vBlocks = verifiedASTNodes.get(uri) || [];
  
  const { currentMode } = require('./ui/statusBar');

  if (blocks && blocks.length > 0) {
    const ranges = showStrictDecorations ? blocks.map((b) => b.range) : [];

    if (currentMode === "Productivity") {
      editor.setDecorations(GhostGutterDecoration, ranges);
      editor.setDecorations(UnverifiedCodeBlockDecoration, []);
    } else {
      editor.setDecorations(UnverifiedCodeBlockDecoration, ranges);
      editor.setDecorations(GhostGutterDecoration, []);
    }
  } else {
      editor.setDecorations(GhostGutterDecoration, []);
      editor.setDecorations(UnverifiedCodeBlockDecoration, []);
  }
  
  editor.setDecorations(VerifiedCodeBlockDecoration, vBlocks.map(b => b.range));
}

// Call this when the user successfully passes a quiz or scaffold
export async function markCurrentBlockVerified() {
    let editor = vscode.window.activeTextEditor;
    
    // If Webview has focus, activeTextEditor might be undefined.
    // Fallback to the first visible editor that has unverified blocks.
    if (!editor) {
        editor = vscode.window.visibleTextEditors.find(e => {
            const b = unverifiedASTNodes.get(e.document.uri.toString());
            return b && b.length > 0;
        });
    }

    if (!editor || !ledger) return;

    const uri = editor.document.uri.toString();
    const blocks = unverifiedASTNodes.get(uri);

    if (blocks && blocks.length > 0) {
        // Pop the first active block
        const verifiedBlock = blocks.shift()!;
        
        // Update unverified map
        unverifiedASTNodes.set(uri, blocks);

        // Add to verified map
        const vBlocks = verifiedASTNodes.get(uri) || [];
        vBlocks.push(verifiedBlock);
        verifiedASTNodes.set(uri, vBlocks);

        // Commit to Ledger so it persists across reloads
        await ledger.registerVerification(uri, verifiedBlock.type, verifiedBlock.id, verifiedBlock.score);

        // Update UI
        updateDecorationsForCurrentMode(editor);
        if (webviewProviderRef) {
            webviewProviderRef.refresh();
        }
    }
}
