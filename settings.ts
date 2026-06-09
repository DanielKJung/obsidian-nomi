import { App, PluginSettingTab, Setting, Notice } from 'obsidian';
import MyQuickChatPlugin from './main';

// --- Settings Interface ---
export interface MyQuickChatSettings {
    openaiApiKey: string;
    modelName: string;
    systemPrompt: string;
    includeVaultContext: boolean; // Keep this if you still want basic keyword search
    // --- New settings for Local Indexing ---
    enableLocalIndexing: boolean;
    embeddingModelName: string; // e.g., 'Xenova/all-MiniLM-L6-v2'
    // Add chunk settings later if needed: chunkSize: number; chunkOverlap: number;

}

// --- Default Settings ---
export const DEFAULT_SETTINGS: MyQuickChatSettings = {
    openaiApiKey: '',
    modelName: 'gpt-3.5-turbo',
    systemPrompt: 'You are a helpful assistant integrated into Obsidian.',
    includeVaultContext: false,
    enableLocalIndexing: false,
    embeddingModelName: 'Xenova/all-MiniLM-L6-v2'
}

// --- Settings Tab Class (Unchanged) ---
export class QuickChatSettingTab extends PluginSettingTab {
    plugin: MyQuickChatPlugin;
    constructor(app: App, plugin: MyQuickChatPlugin) { super(app, plugin); this.plugin = plugin; }
    display(): void {
        const { containerEl } = this;
        containerEl.empty();
        containerEl.createEl('h2', { text: 'My Quick Chat Settings' });
        new Setting(containerEl).setName('OpenAI API Key').setDesc('Enter your secret API key from OpenAI.').addText(text => text.setPlaceholder('sk-...').setValue(this.plugin.settings.openaiApiKey).onChange(async (value) => { this.plugin.settings.openaiApiKey = value.trim(); await this.plugin.saveSettings(); }));
        new Setting(containerEl).setName('OpenAI Model').setDesc('Select the Chat Completions model to use.').addDropdown(dropdown => dropdown.addOption('gpt-3.5-turbo', 'GPT-3.5 Turbo').addOption('gpt-4', 'GPT-4').addOption('gpt-4-turbo-preview', 'GPT-4 Turbo Preview').setValue(this.plugin.settings.modelName).onChange(async (value) => { this.plugin.settings.modelName = value; await this.plugin.saveSettings(); }));
        new Setting(containerEl).setName('System Prompt').setDesc('Optional instructions for the AI assistant.').addTextArea(text => text.setPlaceholder('You are a helpful assistant...').setValue(this.plugin.settings.systemPrompt).onChange(async (value) => { this.plugin.settings.systemPrompt = value; await this.plugin.saveSettings(); }));
        containerEl.createEl('p', { text: 'Get your API key from the OpenAI platform: '}).createEl('a', { text: 'https://platform.openai.com/account/api-keys', href: 'https://platform.openai.com/account/api-keys', attr: { target: '_blank', rel: 'noopener noreferrer'} });

        containerEl.createEl('h3', { text: 'Local Vault Search (RAG - Stage 1)' });

        new Setting(containerEl)
            .setName('Enable Local Vault Indexing')
            .setDesc('Create a local index of your notes for semantic search. Uses Transformers.js for local embeddings.')
            .addToggle(toggle => toggle
                .setValue(this.plugin.settings.enableLocalIndexing)
                .onChange(async (value) => {
                    this.plugin.settings.enableLocalIndexing = value;
                    await this.plugin.saveSettings();
                    if (value) {
                         new Notice("Local indexing enabled. Run 'Index Vault for Local Search' command to build the index.");
                         // Optionally trigger initial indexing or re-initialization of vector store here if needed
                    } else {
                         new Notice("Local indexing disabled.");
                    }
                }));
        
        new Setting(containerEl)
            .setName('Local Embedding Model')
            .setDesc('Specify the HuggingFace model name for local embeddings (e.g., Xenova/all-MiniLM-L6-v2). Requires internet to download model on first use.')
            .addText(text => text
                .setPlaceholder('Xenova/all-MiniLM-L6-v2')
                .setValue(this.plugin.settings.embeddingModelName)
                .onChange(async (value) => {
                    this.plugin.settings.embeddingModelName = value.trim();
                    await this.plugin.saveSettings();
                    // Potentially invalidate/rebuild index if model changes
                    new Notice("Embedding model changed. You might need to re-index your vault.");
                }));
        
        // Add more settings for chunk size, overlap later if desired
    }
}