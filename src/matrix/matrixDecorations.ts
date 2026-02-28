import * as vscode from 'vscode';
import { MatrixStore, CodeBlockRecord } from './matrixStore';

export const VerifiedCodeBlockDecoration = vscode.window.createTextEditorDecorationType({
    backgroundColor: 'rgba(100, 255, 100, 0.1)',
    isWholeLine: true,
    gutterIconPath: vscode.Uri.parse('data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path fill="green" d="M13.854 3.646a.5.5 0 0 1 0 .708l-7 7a.5.5 0 0 1-.708 0l-3.5-3.5a.5.5 0 1 1 .708-.708L6.5 10.293l6.646-6.647a.5.5 0 0 1 .708 0z"/></svg>')
});

export function updateVerifiedDecorations(editor: vscode.TextEditor, store: MatrixStore) {
    if (!editor) { return; }

    const uri = editor.document.uri.toString();
    const records = store.getRecordsForFile(uri);

    const verifiedRanges = records
        .filter(r => r.score >= 0.8) // Threshold for "verified"
        .map(r => new vscode.Range(r.startLine, 0, r.endLine, 0));

    editor.setDecorations(VerifiedCodeBlockDecoration, verifiedRanges);
}
