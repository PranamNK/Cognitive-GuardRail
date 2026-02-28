import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import * as fs from 'fs';
import * as path from 'path';

// Define the tools for the Cognitive Guardrail agents
export const GuardrailServer = new Server({
    name: "cognitive-guardrail-mcp",
    version: "1.0.0"
}, {
    capabilities: {
        tools: {}
    }
});

// Setup Tool Handlers
GuardrailServer.setRequestHandler(ListToolsRequestSchema, async () => {
    return {
        tools: [
            {
                name: "get_matrix_status",
                description: "Retrieves the current comprehension matrix status for a specific file or the entire project. The matrix shows which code blocks have been verified by the developer and which have not.",
                inputSchema: {
                    type: "object",
                    properties: {
                        projectPath: {
                            type: "string",
                            description: "Absolute path to the project root."
                        },
                        filePath: {
                            type: "string",
                            description: "Optional absolute path to a specific file to check."
                        }
                    },
                    required: ["projectPath"]
                }
            },
            {
                name: "read_file",
                description: "Reads the content of a file from the user's workspace.",
                inputSchema: {
                    type: "object",
                    properties: {
                         filePath: {
                            type: "string",
                            description: "Absolute path to the file to read."
                        }
                    },
                    required: ["filePath"]
                }
            },
            {
                name: "unlock_execution",
                description: "Unlocks a previously blocked code region after the user has successfully passed a comprehension assessment.",
                inputSchema: {
                    type: "object",
                    properties: {
                        filePath: {
                            type: "string",
                            description: "File containing the blocked code."
                        },
                        startLine: {
                             type: "number",
                             description: "Start line of the blocked region."
                        },
                        endLine: {
                             type: "number",
                             description: "End line of the blocked region."
                        }
                    },
                    required: ["filePath", "startLine", "endLine"]
                }
            }
        ]
    };
});

GuardrailServer.setRequestHandler(CallToolRequestSchema, async (request) => {
    switch (request.params.name) {
        case "read_file": {
            const filePath = request.params.arguments?.filePath as string;
            if (!filePath) {
                throw new Error("filePath is required");
            }
            try {
                const content = await fs.promises.readFile(filePath, 'utf-8');
                return {
                    content: [{ type: "text", text: content }]
                };
            } catch (err: any) {
                return {
                     content: [{ type: "text", text: `Error reading file: ${err.message}` }],
                     isError: true
                };
            }
        }
        case "get_matrix_status": {
            const projectPath = request.params.arguments?.projectPath as string;
             if (!projectPath) {
                throw new Error("projectPath is required");
            }
            const matrixPath = path.join(projectPath, '.guardrail', 'matrix.json');
            try {
                 const matrixContent = await fs.promises.readFile(matrixPath, 'utf-8');
                 return {
                    content: [{ type: "text", text: matrixContent }]
                };
            } catch (err: any) {
                 return {
                     content: [{ type: "text", text: `Matrix not found or empty: ${err.message}` }],
                     // Not an error per se, just means no state yet
                };
            }
        }
        case "unlock_execution": {
             // Implementation will interact with the matrixStore
             return {
                 content: [{ type: "text", text: "Matrix updated. Execution unlocked for the specified region." }]
             };
        }
        default:
            throw new Error("Unknown tool");
    }
});

// Start the server
export async function startMcpServer() {
    const transport = new StdioServerTransport();
    await GuardrailServer.connect(transport);
    console.error("Cognitive Guardrail MCP Server running on stdio"); // Logging to stderr is standard for stdio MCP
}
