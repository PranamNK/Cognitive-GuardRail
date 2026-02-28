import * as vscode from 'vscode';
import * as sqlite3 from 'sqlite3';
import * as path from 'path';
import * as fs from 'fs';

export class KnowledgeLedger {
    private db: sqlite3.Database;

    constructor(context: vscode.ExtensionContext) {
        // Use the global storage path for the extension
        const storagePath = context.globalStorageUri.fsPath;
        if (!fs.existsSync(storagePath)) {
            fs.mkdirSync(storagePath, { recursive: true });
        }

        const dbPath = path.join(storagePath, 'cognitive-guardrail.db');
        this.db = new sqlite3.Database(dbPath, (err) => {
            if (err) {
                console.error("Error opening SQLite database", err);
            } else {
                this.initDb();
            }
        });
    }

    private initDb() {
        this.db.run(`
            CREATE TABLE IF NOT EXISTS verified_blocks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                file_uri TEXT NOT NULL,
                ast_node_type TEXT NOT NULL,
                content_hash TEXT NOT NULL,
                complexity_score INTEGER,
                verified_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `);
    }

    public async registerVerification(uri: string, nodeType: string, contentHash: string, score: number = 1): Promise<void> {
        return new Promise((resolve, reject) => {
            this.db.run(
                `INSERT INTO verified_blocks (file_uri, ast_node_type, content_hash, complexity_score) VALUES (?, ?, ?, ?)`,
                [uri, nodeType, contentHash, score],
                (err) => {
                    if (err) reject(err);
                    else resolve();
                }
            );
        });
    }

    public async checkVerification(uri: string, contentHash: string): Promise<boolean> {
        return new Promise((resolve, reject) => {
            this.db.get(
                `SELECT * FROM verified_blocks WHERE file_uri = ? AND content_hash = ? ORDER BY verified_at DESC LIMIT 1`,
                [uri, contentHash],
                (err, row) => {
                    if (err) {
                        reject(err);
                    } else {
                        resolve(!!row);
                    }
                }
            );
        });
    }

    public async getUnderstandingScore(): Promise<number> {
        // Just a mock metric derived from the DB for now
        return new Promise((resolve, reject) => {
            this.db.get(
                `SELECT COUNT(*) as count FROM verified_blocks`,
                [],
                (err, row: any) => {
                    if (err) reject(err);
                    else {
                        const count = row ? row.count : 0;
                        resolve(Math.min(100, count * 5)); // cap at 100
                    }
                }
            );
        });
    }
}
