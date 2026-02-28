import * as vscode from 'vscode';
import { MatrixStore, CodeBlockRecord } from './matrixStore';
import * as path from 'path';

export class MatrixProvider implements vscode.TreeDataProvider<MatrixTreeItem> {
    private _onDidChangeTreeData: vscode.EventEmitter<MatrixTreeItem | undefined | void> = new vscode.EventEmitter<MatrixTreeItem | undefined | void>();
    readonly onDidChangeTreeData: vscode.Event<MatrixTreeItem | undefined | void> = this._onDidChangeTreeData.event;

    constructor(private store: MatrixStore) {}

    refresh(): void {
        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element: MatrixTreeItem): vscode.TreeItem {
        return element;
    }

    getChildren(element?: MatrixTreeItem): Thenable<MatrixTreeItem[]> {
        if (!element) {
            // Root elements: Group by file
           const records = this.store.getAllRecords();
           const grouped = this.groupByFile(records);
           const items = Object.entries(grouped).map(([filePath, fileRecords]) => {
               const fileName = path.basename(vscode.Uri.parse(filePath).fsPath);
               const isVerified = fileRecords.every(r => r.score >= 0.8);
               return new MatrixTreeItem(
                   isVerified ? `[Verified] ${fileName}` : `[Unverified] ${fileName}`,
                   vscode.TreeItemCollapsibleState.Collapsed,
                   filePath,
                   fileRecords
               );
           });
           return Promise.resolve(items);
        } else if (element.records && element.records.length > 0) {
             // Children: Individual blocks
             const children = element.records.map(r => {
                const status = r.score >= 0.8 ? '[Pass]' : '[Fail]';
                return new MatrixTreeItem(
                    `${status} Lines ${r.startLine}-${r.endLine} (Score: ${r.score})`,
                    vscode.TreeItemCollapsibleState.None,
                    element.filePath,
                    [],
                    {
                        command: 'cognitive-guardrail.openFile',
                        title: 'Open File',
                        arguments: [vscode.Uri.parse(element.filePath), r.startLine]
                    }
                );
             });
             return Promise.resolve(children);
        }
        return Promise.resolve([]);
    }

    private groupByFile(records: CodeBlockRecord[]): Record<string, CodeBlockRecord[]> {
        return records.reduce((acc, curr) => {
            if (!acc[curr.filePath]) { acc[curr.filePath] = []; }
            acc[curr.filePath].push(curr);
            return acc;
        }, {} as Record<string, CodeBlockRecord[]>);
    }
}

export class MatrixTreeItem extends vscode.TreeItem {
    constructor(
        public readonly label: string,
        public readonly collapsibleState: vscode.TreeItemCollapsibleState,
        public readonly filePath: string,
        public readonly records?: CodeBlockRecord[],
        public readonly command?: vscode.Command
    ) {
        super(label, collapsibleState);
        this.tooltip = `${this.label}`;
    }
}
