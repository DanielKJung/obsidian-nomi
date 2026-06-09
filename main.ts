import { App, Notice, Plugin, PluginSettingTab, Setting, requestUrl, ItemView, WorkspaceLeaf, TFile, WorkspaceSplit, MarkdownView, EditorPosition } from 'obsidian'; // Added WorkspaceSplit
import { ChatView } from './view'; // Import the ChatView class
import { QuickChatSettingTab, MyQuickChatSettings, DEFAULT_SETTINGS } from './settings'; // Import settings interface and default settings
import { VIEW_TYPE_QUICK_CHAT, VIEW_ICON } from './constants'; // Import constants
import { startIndexing } from './indexingService'; // Adjust path if needed
import { initVectorStore, saveVectorStore, searchVectorStore } from './vectorStore'; // Adjust path
import { pipeline } from '@xenova/transformers'; // For getting embed dimension



// --- Main Plugin Class ---
export default class MyQuickChatPlugin extends Plugin {
    settings: MyQuickChatSettings;
    // --- Feature 2 State: Store the last active editor leaf ---
    lastActiveEditorLeaf: WorkspaceLeaf | null = null;
    lastEditorCursorPosition: EditorPosition | null = null;



    async onload() {
        console.log('Loading My Quick Chat Plugin');
        await this.loadSettings();

        // Initialize vector store (pass app instance and embedding dimension)
        // We need to load the model once to get its dimension for initializing Orama
        if (this.settings.enableLocalIndexing) {
            try {
                const modelName = this.settings.embeddingModelName || 'Xenova/all-MiniLM-L6-v2';
                const preExtractor = await pipeline('feature-extraction', modelName);
                const tempOutput = await preExtractor("test", { pooling: 'mean', normalize: true });
                const dimension = tempOutput.data.length;
                await initVectorStore(this.app, dimension);
            } catch (e) {
                console.error("Failed to initialize vector store on load:", e);
                new Notice("Failed to initialize local index. Some features might not work.");
            }
        }


        this.addCommand({
            id: 'index-vault-local',
            name: 'Index Vault for Local Search',
            callback: async () => {
                if (!this.settings.enableLocalIndexing) {
                    new Notice("Local indexing is disabled in settings.");
                    return;
                }
                await startIndexing(this.app, false); // false = don't force reindex all
            }
        });

        this.addCommand({
            id: 'force-reindex-vault-local',
            name: 'Force Re-index Vault for Local Search',
            callback: async () => {
                if (!this.settings.enableLocalIndexing) {
                    new Notice("Local indexing is disabled in settings.");
                    return;
                }
                await startIndexing(this.app, true); // true = force reindex all
            }
        });

        // Example command to test search (for development)
        this.addCommand({
            id: 'test-local-search',
            name: 'Test Local Search',
            editorCallback: async (editor) => {
                if (!this.settings.enableLocalIndexing) {
                    new Notice("Local indexing is disabled.");
                    return;
                }
                const query = editor.getSelection();
                if (!query) {
                    new Notice("Please select some text to search.");
                    return;
                }
                try {
                    const modelName = this.settings.embeddingModelName || 'Xenova/all-MiniLM-L6-v2';
                    const extractor = await pipeline('feature-extraction', modelName);
                    const output = await extractor(query, { pooling: 'mean', normalize: true });
                    const queryVector = Array.from(output.data as Float32Array);
                    const results = await searchVectorStore(queryVector, 5);
                    console.log("Search results:", results);
                    new Notice(`Found ${results.length} results. Check console.`);
                    // You could display these results in a modal or the chat view
                } catch (e) {
                    console.error("Test search error:", e);
                    new Notice("Test search failed. Check console.");
                }
            }
        });




        this.registerView(
            VIEW_TYPE_QUICK_CHAT,
            (leaf) => new ChatView(leaf, this)
        );

        this.addSettingTab(new QuickChatSettingTab(this.app, this));

        // --- Toggle Chat Command ---
        this.addCommand({
            id: 'toggle-quick-chat', // Renamed for clarity
            name: 'Toggle Quick Chat Sidebar',
            hotkeys: [{ modifiers: ["Alt"], key: " " }], // Option+Space on Mac
            callback: () => {
                this.activateView();
            }
        });

        // --- Send Message Command ---
        this.addCommand({
            id: 'send-quick-chat-message',
            name: 'Send Quick Chat Message',
            hotkeys: [{ modifiers: ["Mod"], key: "Enter" }], // Cmd/Ctrl + Enter
            callback: () => {
                // Find the active ChatView instance and trigger send
                const chatLeaf = this.app.workspace.getLeavesOfType(VIEW_TYPE_QUICK_CHAT)[0];
                if (chatLeaf && chatLeaf.view instanceof ChatView) {
                    (chatLeaf.view as ChatView).triggerSend();
                } else {
                     // Optional: Notice if chat isn't open?
                     // new Notice("Quick Chat view is not open.");
                }
            }
        });
        // --- Feature 2: Toggle Focus Command ---
        this.addCommand({
            id: 'focus-toggle-chat-editor',
            name: 'Toggle Focus between Chat and Editor',
            // Example hotkey - user can change this in settings
            hotkeys: [{ modifiers: ["Alt"], key: "S" }], // Alt+S
            callback: () => {
                this.toggleFocus();
            }
        });

        this.addRibbonIcon(VIEW_ICON, 'Toggle Quick Chat', () => {
             this.activateView();
        });

        console.log('My Quick Chat commands and view registered');
    }

    async onunload() {
        console.log('Unloading My Quick Chat Plugin');
        this.app.workspace.detachLeavesOfType(VIEW_TYPE_QUICK_CHAT);
        if (this.settings.enableLocalIndexing) {
            await saveVectorStore(this.app); // Save DB on unload
        }
    
    }

    async loadSettings() {
        this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
    }

    async saveSettings() {
        await this.saveData(this.settings);
    }

    async activateView() {
        const { workspace } = this.app;
        const rightSplit = workspace.rightSplit; // Get reference to the right sidebar split

        // Check if right sidebar exists
        if (!rightSplit) {
             console.error("Right sidebar split not found.");
             new Notice("Cannot activate chat: Right sidebar not available.");
             return;
        }

        const leaves = workspace.getLeavesOfType(VIEW_TYPE_QUICK_CHAT);
        const currentActiveLeaf = workspace.activeLeaf; // Get currently active leaf before any changes

        // TODO: workspace.activeLeaf is deprecated. Using it here to directly compare
        // the currently focused leaf object with the chat leaf, as there's no
        // perfect alternative for this specific comparison across all view types.
        // Null is handled implicitly/explicitly in subsequent checks.


        if (currentActiveLeaf && currentActiveLeaf.view instanceof MarkdownView) {
            this.lastActiveEditorLeaf = currentActiveLeaf;
            this.lastEditorCursorPosition = currentActiveLeaf.view.editor.getCursor();
            // console.log("Stored editor state:", this.lastActiveEditorLeaf?.id, this.lastEditorCursorPosition);
       }

        if (leaves.length > 0) {
            // Chat view leaf exists
            const existingLeaf = leaves[0];
            const view = existingLeaf.view;

            // --- Scenario 3 Check: Is the Chat View the ACTIVE leaf in the OPEN right sidebar? ---
            const isChatActiveInOpenRightSidebar =
                !rightSplit.collapsed && // Is the right sidebar currently open?
                currentActiveLeaf === existingLeaf; // Is the globally active leaf our chat leaf?
                // We don't strictly need existingLeaf.getRoot() === rightSplit here,
                // because if activeLeaf === existingLeaf, and the leaf exists,
                // activating it will place it correctly if it wasn't already.
                // But the crucial part is checking if it's *already* the active one.

            if (isChatActiveInOpenRightSidebar) {
                // Action for Scenario 3: Collapse the right sidebar
                rightSplit.collapse();
                // Don't focus input when collapsing
            } else {
                // Action for Scenario 2 (and edge cases where chat exists but isn't active/visible):
                // Make sure the sidebar is open
                if (rightSplit.collapsed) {
                   rightSplit.expand();
                }
                // Make the existing chat leaf the active one
                workspace.setActiveLeaf(existingLeaf); // false = don't push history, true = focus the pane
                // Reveal just in case, although setActiveLeaf usually handles this
                workspace.revealLeaf(existingLeaf);
                // Focus the input field
                if (view instanceof ChatView) {
                     (view as ChatView).focusInput();
                }
            }
        } else {
            // Action for Scenario 1: Chat view doesn't exist
            // Create the leaf in the right sidebar
            const newLeaf = workspace.getRightLeaf(false);
             if (!newLeaf) {
                 console.error("Could not get or create right leaf.");
                 new Notice("Could not open chat in the right sidebar.");
                 return;
            }
            // Set the view type in the new leaf
            await newLeaf.setViewState({ type: VIEW_TYPE_QUICK_CHAT, active: true });
             // Ensure sidebar is open before activating leaf
             if (rightSplit.collapsed) { rightSplit.expand(); }
            workspace.setActiveLeaf(newLeaf);
            // workspace.revealLeaf(newLeaf); // Probably not needed

            // Access the view instance and focus the input
            const view = newLeaf.view;
            if (view instanceof ChatView) {
                 (view as ChatView).focusInput();
            }
        }
    }

    // --- Feature 2: Toggle Focus Logic ---
    toggleFocus() {
        const { workspace } = this.app;
        const currentLeaf = workspace.activeLeaf;
        const chatLeaves = workspace.getLeavesOfType(VIEW_TYPE_QUICK_CHAT);

        if (chatLeaves.length === 0) {
            // Chat view isn't open, try to focus last known editor
            const targetEditorLeaf = this.lastActiveEditorLeaf; // Use stored leaf
            if (targetEditorLeaf) {
                workspace.setActiveLeaf(targetEditorLeaf);
                // Attempt to restore cursor position (using integrated logic now)
                const view = targetEditorLeaf.view;
                if (view instanceof MarkdownView && view.editor && this.lastEditorCursorPosition) {
                    setTimeout(() => { // Use timeout for safety
                       try {
                           if(view.editor) { // Re-check inside timeout
                              view.editor.focus(); // Explicitly focus editor
                              view.editor.setCursor(this.lastEditorCursorPosition!); // Use non-null assertion or check again
                              view.editor.scrollIntoView({ from: this.lastEditorCursorPosition!, to: this.lastEditorCursorPosition! }, true);
                           }
                       } catch (e) { console.error("Error restoring cursor/focus:", e); }
                    }, 50);
                }
            }
            // No need for fallback here as chat isn't involved
            return;
        }

        // Chat view IS open
        const chatLeaf = chatLeaves[0];
        const chatView = chatLeaf.view as ChatView;

        if (currentLeaf === chatLeaf) {
            // --- Focus is currently on Chat -> Switch TO Editor ---
            const targetEditorLeaf = this.lastActiveEditorLeaf; // Get stored leaf

            if (targetEditorLeaf) {
                // 1. Activate the editor leaf
                workspace.setActiveLeaf(targetEditorLeaf);

                // 2. Use setTimeout to reliably focus the editor and set cursor AFTER leaf activation
                setTimeout(() => {
                    const view = targetEditorLeaf.view; // Get view inside timeout
                    if (view && view instanceof MarkdownView && view.editor) {
                        try {
                            // FOCUS the editor component itself
                            view.editor.focus();

                            // RESTORE cursor position if available
                            if (this.lastEditorCursorPosition) {
                                view.editor.setCursor(this.lastEditorCursorPosition);
                                view.editor.scrollIntoView({ from: this.lastEditorCursorPosition, to: this.lastEditorCursorPosition }, true);
                            }
                         } catch (error) {
                             console.error("Error focusing editor or setting cursor:", error);
                         }
                    }
                }, 50); // Delay might need minor adjustment

            } else {
                // Fallback: No specific editor stored, find *any* markdown editor and activate it
                const editorLeaves = workspace.getLeavesOfType("markdown");
                const mostRecentEditor = editorLeaves.find(leaf => leaf.view instanceof MarkdownView);
                if (mostRecentEditor) {
                    workspace.setActiveLeaf(mostRecentEditor);
                    // Attempt to focus the editor in the fallback case too
                     setTimeout(() => {
                        const fallbackView = mostRecentEditor.view;
                        if (fallbackView instanceof MarkdownView && fallbackView.editor) {
                           try { fallbackView.editor.focus(); } catch(e) { console.error("Error focusing fallback editor:", e); }
                        }
                     }, 50);
                }
            }
        } else {
            // --- Focus is currently NOT on Chat -> Switch TO Chat ---
            // Store state of the current editor *before* switching
            if (currentLeaf && currentLeaf.view instanceof MarkdownView) {
                this.lastActiveEditorLeaf = currentLeaf;
                try { // Add try-catch for safety accessing editor
                   this.lastEditorCursorPosition = currentLeaf.view.editor.getCursor();
                } catch (e) {
                   console.error("Error getting cursor pos:", e);
                   this.lastEditorCursorPosition = null;
                }
            }
            // Switch focus to chat view
            workspace.setActiveLeaf(chatLeaf);
            chatView.focusInput(); // ChatView's method handles its own input focus
        }
    }


    // --- API Call Logic (Unchanged from previous version) ---
    async handleChatSubmit(input: string, history: { role: 'user' | 'assistant', content: string }[]): Promise<string | null> {
        const apiKey = this.settings.openaiApiKey;
        const model = this.settings.modelName;
        const systemPrompt = this.settings.systemPrompt;

        if (!apiKey) {
            new Notice("OpenAI API Key not found. Please configure it in the My Quick Chat plugin settings.");
            return null;
        }


        let vaultContext = "";

        // *** NEW: Local RAG Context Retrieval ***
        if (this.settings.enableLocalIndexing) {
            try {
                // 1. Embed the user's input query
                const modelName = this.settings.embeddingModelName || 'Xenova/all-MiniLM-L6-v2';
                const extractor = await pipeline('feature-extraction', modelName);
                const output = await extractor(input, { pooling: 'mean', normalize: true });
                const queryVector = Array.from(output.data as Float32Array);

                // 2. Search the vector store
                const searchResults = await searchVectorStore(queryVector, 3); // Get top 3 chunks

                if (searchResults.length > 0) {
                    vaultContext = "Relevant information from your vault:\n\n";
                    searchResults.forEach(doc => {
                        vaultContext += `--- Context from: ${doc.path} ---\n${doc.content}\n\n`;
                    });
                    console.log("Retrieved local context:", vaultContext);
                } else {
                    console.log("No relevant local context found for query.");
                }

            } catch (e) {
                console.error("Error retrieving local vault context:", e);
                new Notice("Error retrieving local vault context. Check console.");
            }
        }

        const messages = [];
        if (systemPrompt && systemPrompt.trim() !== '') {
            messages.push({ role: 'system', content: systemPrompt.trim() });
        }

        if (vaultContext) {
            messages.push({
                role: 'user', // Or system, depending on how you want to frame it
                content: `Based on the following context from my notes, please answer my query.\n\nVAULT CONTEXT:\n${vaultContext}\nEND VAULT CONTEXT\n\n---\n\nUser Query:`
            });
        }
    
        messages.push(...history.map(msg => ({
            role: msg.role,
            content: msg.content
        })));
        messages.push({ role: 'user', content: input }); // The actual user input






        try {
            const response = await requestUrl({
                url: 'https://api.openai.com/v1/chat/completions',
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${apiKey}`
                },
                body: JSON.stringify({ model: model, messages: messages }),
                throw: false
            });

            // console.log("OpenAI API Response:", response); // Keep for debugging if needed

            if (response.status >= 200 && response.status < 300) {
                const jsonResponse = response.json;
                if (jsonResponse?.choices?.[0]?.message?.content) {
                    return jsonResponse.choices[0].message.content.trim();
                } else {
                    console.error("Invalid response structure:", jsonResponse);
                    new Notice("Received an invalid response structure from OpenAI.");
                    return `Error: Invalid response structure. Check console.`;
                }
            } else {
                console.error(`OpenAI API Error (${response.status}):`, response.text || response.json);
                const errorDetails = response.json?.error?.message || response.text || `HTTP status ${response.status}`;
                new Notice(`OpenAI API Error: ${errorDetails}`);
                return `API Error: ${errorDetails}`;
            }

        } catch (error) {
            console.error("Error making request to OpenAI:", error);
            new Notice(`Network or other error calling OpenAI: ${error.message}`);
            return `Error: ${error.message}`;
        }
    }
}