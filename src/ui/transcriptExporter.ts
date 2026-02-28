import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import PDFDocument from 'pdfkit';
import { MatrixStore } from '../matrix/matrixStore';

export async function exportMasteryTranscript(store: MatrixStore) {
    const workspaceFolders = vscode.workspace.workspaceFolders;
    if (!workspaceFolders) {
        vscode.window.showErrorMessage('No workspace open to export transcript from.');
        return;
    }

    const rootPath = workspaceFolders[0].uri.fsPath;
    const records = store.getAllRecords();

    if (records.length === 0) {
        vscode.window.showInformationMessage('No matrix data available to export.');
        return;
    }

    // JSON-LD Generation
    const jsonLdData = {
        "@context": "https://schema.org/",
        "@type": "Course",
        "name": `Mastery Transcript for ${path.basename(rootPath)}`,
        "provider": {
            "@type": "Organization",
            "name": "Cognitive Guardrail"
        },
        "hasCourseInstance": records.map(r => ({
            "@type": "CourseInstance",
            "courseMode": "Online",
            "description": `Verified understanding of ${r.filePath} Lines ${r.startLine}-${r.endLine}`,
            "aggregateRating": {
                "@type": "AggregateRating",
                "ratingValue": r.score,
                "bestRating": 1
            }
         }))
    };

    // Export Paths
    const jsonPath = path.join(rootPath, '.guardrail', 'mastery-transcript.jsonld');
    const pdfPath = path.join(rootPath, '.guardrail', 'mastery-transcript.pdf');

    fs.writeFileSync(jsonPath, JSON.stringify(jsonLdData, null, 2));

    // PDF Generation
    const doc = new PDFDocument();
    doc.pipe(fs.createWriteStream(pdfPath));

    doc.fontSize(25).text('Cognitive Guardrail Mastery Transcript', { align: 'center' });
    doc.moveDown();
    doc.fontSize(16).text(`Project: ${path.basename(rootPath)}`);
    doc.fontSize(12).text(`Date: ${new Date().toLocaleDateString()}`);
    doc.moveDown(2);

    doc.fontSize(14).text('Verified Logic Blocks:', { underline: true });
    doc.moveDown();

    records.filter(r => r.score >= 0.8).forEach(r => {
        const fileBase = path.basename(vscode.Uri.parse(r.filePath).fsPath);
        doc.fontSize(12).text(`• ${fileBase} (Lines ${r.startLine} - ${r.endLine}) - Score: ${r.score}`);
    });

    doc.end();

    const uri = vscode.Uri.file(pdfPath);
    vscode.window.showInformationMessage('Mastery Transcript Exported Successfully!', 'Open PDF').then(selection => {
        if (selection === 'Open PDF') {
             vscode.env.openExternal(uri);
        }
    });
}
