import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';

export interface CodeBlockRecord {
    filePath: string;
    startLine: number;
    endLine: number;
    score: number; // 0 to 1
    timestamp: number;
}

export interface MatrixData {
    records: CodeBlockRecord[];
}

export class MatrixStore {
    private matrixPath: string;
    private data: MatrixData = { records: [] };

    constructor(workspaceRoot: string) {
        const guardrailDir = path.join(workspaceRoot, '.guardrail');
        if (!fs.existsSync(guardrailDir)) {
            fs.mkdirSync(guardrailDir, { recursive: true });
        }
        this.matrixPath = path.join(guardrailDir, 'matrix.json');
        this.load();
    }

    private load() {
        if (fs.existsSync(this.matrixPath)) {
            try {
                const raw = fs.readFileSync(this.matrixPath, 'utf8');
                this.data = JSON.parse(raw);
            } catch (e) {
                console.error("Failed to load matrix data", e);
            }
        }
    }

    private save() {
        try {
            fs.writeFileSync(this.matrixPath, JSON.stringify(this.data, null, 2));
        } catch (e) {
            console.error("Failed to save matrix data", e);
        }
    }

    public addRecord(record: CodeBlockRecord) {
        // Ideally handle merging overlaps here. For now, simple append.
        this.data.records.push(record);
        this.save();
    }

    public getRecordsForFile(filePath: string): CodeBlockRecord[] {
        return this.data.records.filter(r => r.filePath === filePath);
    }
    
    public getAllRecords(): CodeBlockRecord[] {
        return this.data.records;
    }
}
