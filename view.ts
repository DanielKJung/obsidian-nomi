import { ItemView, WorkspaceLeaf, Notice } from 'obsidian';
import MyQuickChatPlugin from './main';
import { VIEW_TYPE_QUICK_CHAT, VIEW_ICON } from './constants';


// --- Chat View Class ---
export class ChatView extends ItemView {
    plugin: MyQuickChatPlugin;
    chatHistory: { role: 'user' | 'assistant', content: string }[] = [];
    displayArea: HTMLElement;
    inputEl: HTMLInputElement;
    sendButton: HTMLButtonElement; // Reference to send button
    isLoading: boolean = false;

    constructor(leaf: WorkspaceLeaf, plugin: MyQuickChatPlugin) {
        super(leaf);
        this.plugin = plugin;
    }

    getViewType(): string { return VIEW_TYPE_QUICK_CHAT; }
    getDisplayText(): string { return "Quick Chat"; }
    getIcon(): string { return VIEW_ICON; }

    async onOpen() {
        const container = this.containerEl.children[1];
        container.empty();
        container.addClass('quick-chat-view-content');

        this.displayArea = container.createDiv({ cls: "chat-display" });
        // Adjusted height calculation slightly for robustness
        this.displayArea.style.height = "calc(100% - 45px)";
        this.displayArea.style.overflowY = "auto";
        this.displayArea.style.borderBottom = "1px solid var(--background-modifier-border)";
        this.displayArea.style.marginBottom = "5px"; // Reduced margin
        this.displayArea.style.padding = "5px";

        const inputContainer = container.createDiv({ cls: 'chat-input-container'});
        inputContainer.style.height = "35px"; // Reduced height
        inputContainer.style.display = "flex";
        inputContainer.style.paddingTop = "5px"; // Add padding top

        this.inputEl = inputContainer.createEl("input", { type: "text", placeholder: "Type your message..." });
        this.inputEl.style.flexGrow = "1";
        this.inputEl.style.marginRight = "5px";

        // Store reference to send button
        this.sendButton = inputContainer.createEl("button", { text: "Send" });
        this.sendButton.style.height = "100%";

        // --- Event Listeners ---
        this.inputEl.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' && !event.shiftKey && !this.isLoading) {
                event.preventDefault();
                this._sendMessage(); // Call refactored send logic
            }
        });

        this.sendButton.addEventListener('click', () => {
             if (!this.isLoading) {
                 this._sendMessage(); // Call refactored send logic
             }
        });

        this.chatHistory.forEach(msg => this.renderMessage(msg.role, msg.content));

        // Don't focus automatically here, let activateView handle it
        // setTimeout(() => this.inputEl.focus(), 50);
    }

    async onClose() {
        console.log("Quick Chat view closed");
    }

    // --- Refactored Send Logic ---
    private async _sendMessage() {
        if (this.isLoading) return; // Double check loading state

        const inputText = this.inputEl.value.trim();
        if (inputText) {
            this.addMessage('user', inputText);
            this.inputEl.value = ''; // Clear input
            this.setLoading(true);

            try {
                const assistantResponse = await this.plugin.handleChatSubmit(inputText, this.chatHistory);
                if (assistantResponse) {
                    this.addMessage('assistant', assistantResponse);
                }
            } catch (error) {
                console.error("Chat submission error:", error);
                new Notice("An error occurred processing the message.");
                this.addMessage('assistant', `Error: ${error.message || 'Unknown error'}`);
            } finally {
                this.setLoading(false);
                // // Only refocus if the input element itself was likely the trigger
                // // (This helps prevent unwanted focus jumps when Cmd+Enter is used)
                // if (this.app.workspace.activeLeaf?.view === this && document.activeElement === this.inputEl) {
                //      this.inputEl.focus();
                // }
                // --- Feature 1: Always refocus input after send completes ---
                this.focusInput();

            }
        }
    }

    // --- Method to trigger send externally (e.g., via command) ---
    public triggerSend() {
        this._sendMessage();
    }

    // --- Method to focus the input field ---
    public focusInput() {
        // Ensure the view is actually visible before trying to focus
        if (this.leaf.view === this && this.inputEl) {
            setTimeout(() => {
                 // Check element exists again inside timeout just in case
                if (this.inputEl) {
                    this.inputEl.focus();
                    const textLength = this.inputEl.value.length;
                    this.inputEl.selectionStart = textLength;
                    this.inputEl.selectionEnd = textLength;
                }
            }, 50); // Timeout helps ensure element is rendered and ready
        }
    }

    
    // --- Helper Methods (Moved setLoading logic inside) ---
    setLoading(loading: boolean) {
        this.isLoading = loading;
        // Ensure elements exist before trying to modify them
        if (this.inputEl) this.inputEl.disabled = loading;
        if (this.sendButton) this.sendButton.disabled = loading;

        if (loading) {
            if (this.inputEl) this.inputEl.placeholder = "Thinking...";
            if (this.sendButton) this.sendButton.textContent = "...";
        } else {
            if (this.inputEl) this.inputEl.placeholder = "Type your message...";
            if (this.sendButton) this.sendButton.textContent = "Send";
        }
    }

    addMessage(role: 'user' | 'assistant', content: string) {
        this.chatHistory.push({ role, content });
        this.renderMessage(role, content);
    }

    renderMessage(role: 'user' | 'assistant', content: string) {
        if (!this.displayArea) return; // Guard against race conditions
        const messageEl = this.displayArea.createDiv({ cls: `chat-message ${role}` });
        messageEl.createEl('strong', { text: `${role === 'user' ? 'You' : 'Assistant'}: ` });
        messageEl.createSpan({ text: content });
        this.displayArea.scrollTop = this.displayArea.scrollHeight;
    }
}
