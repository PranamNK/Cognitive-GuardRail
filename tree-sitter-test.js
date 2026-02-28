const path = require('path');
const fs = require('fs');
const WebTreeSitter = require("web-tree-sitter");
const Parser = WebTreeSitter.Parser || WebTreeSitter;
const LanguageObj = WebTreeSitter.Language || Parser.Language;

async function testParser() {
    try {
        const Parser = require('web-tree-sitter');
        
        console.log("Initializing parser...");
        
        await Parser.init({
            locateFile() {
                const wasmPath = path.join(__dirname, 'node_modules', 'web-tree-sitter', 'tree-sitter.wasm');
                console.log("Locating parser WASM at:", wasmPath);
                return wasmPath;
            }
        });
        
        console.log("Parser initialized!");
        const parser = new Parser();
        
        const langPath = path.join(__dirname, 'node_modules', 'tree-sitter-wasms', 'out', 'tree-sitter-typescript.wasm');
        console.log("Loading typescript WASM from:", langPath);
        
        if (!fs.existsSync(langPath)) {
            throw new Error(`Lang WASM not found at ${langPath}`);
        }
        
        // This relies on the tree-sitter-wasms package being installed
        const Lang = await Parser.Language.load(langPath);
        parser.setLanguage(Lang);

        console.log("SUCCESS");
    } catch (e) {
        console.error("FAILED TO LOAD:");
        console.error(e);
    }
}

testParser();
