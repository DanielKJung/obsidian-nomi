// src/indexingService.ts
import { App, TFile, Notice } from 'obsidian';
import { initVectorStore, addDocumentsToVectorStore, saveVectorStore, LocalDocument, getDocumentByPath, deleteDocumentsByPath } from './vectorStore';
import { pipeline, env } from '@xenova/transformers';

// To prevent HuggingFace CDN downloads, you can host models locally
// or use a specific commit hash, but for simplicity, we'll let it download.
// env.allowRemoteModels = true; // Default is true
// env.localModelPath = '/path/to/your/local/models'; // Optional: if you host models

// Singleton for the embedding pipeline
let extractor: any = null;
let embeddingDimensionInternal: number | null = null;

async function getEmbeddingPipeline() {
  if (!extractor) {
    try {
      const modelName = getSettings().embeddingModelName || 'Xenova/all-MiniLM-L6-v2';
      extractor = await pipeline('feature-extraction', modelName);
      // Dynamically get embedding dimension
      const tempOutput = await extractor("test", { pooling: 'mean', normalize: true });
      embeddingDimensionInternal = tempOutput.data.length;
      console.log(`Embedding model loaded: ${modelName}, Dimension: ${embeddingDimensionInternal}`);
    } catch (e) {
      console.error("Failed to load embedding model:", e);
      new Notice("Failed to load embedding model. Local indexing will not work. Check console.");
      throw e;
    }
  }
  return { extractor, dimension: embeddingDimensionInternal! };
}


const CHUNK_SIZE = 512; // Max tokens for all-MiniLM-L6-v2. Adjust if using different model.
const CHUNK_OVERLAP = 50; // How many tokens to overlap between chunks

function chunkText(text: string, chunkSize: number, chunkOverlap: number): string[] {
  // Simple whitespace-based tokenization for chunking
  const words = text.split(/\s+/);
  const chunks: string[] = [];
  let currentChunk: string[] = [];

  for (let i = 0; i < words.length; i++) {
    currentChunk.push(words[i]);
    if (currentChunk.length >= chunkSize) {
      chunks.push(currentChunk.join(' '));
      // Create overlap
      currentChunk = currentChunk.slice(currentChunk.length - chunkOverlap);
    }
  }
  if (currentChunk.length > 0) {
    chunks.push(currentChunk.join(' '));
  }
  return chunks;
}

export async function startIndexing(app: App, forceReindexAll: boolean = false): Promise<void> {
  if (!getSettings().enableLocalIndexing) {
    new Notice("Local indexing is disabled in settings.");
    return;
  }

  new Notice('Local indexing started...');
  console.log('Local indexing started...');

  let processedFileCount = 0;
  let newChunksAdded = 0;

  try {
    const { extractor, dimension } = await getEmbeddingPipeline();
    if (!extractor || !dimension) {
        new Notice("Embedding model not available. Indexing aborted.");
        return;
    }
    await initVectorStore(app, dimension); // Pass dimension

    const files = app.vault.getMarkdownFiles();

    for (const file of files) {
      try {
        const fileMtime = file.stat.mtime;

        if (!forceReindexAll) {
            const existingDocs = await getDocumentByPath(file.path);
            if (existingDocs && existingDocs.length > 0 && existingDocs.every(doc => doc.mtime === fileMtime)) {
                // console.log(`Skipping ${file.path}, mtime unchanged.`);
                processedFileCount++;
                continue;
            }
            // If mtime changed or no existing docs, remove old ones before re-adding
            if (existingDocs && existingDocs.length > 0) {
                await deleteDocumentsByPath(file.path);
            }
        } else {
            // Force reindex: remove any existing docs for this path
            await deleteDocumentsByPath(file.path);
        }

        const content = await app.vault.cachedRead(file);
        if (!content.trim()) {
          // console.log(`Skipping empty file: ${file.path}`);
          processedFileCount++;
          continue;
        }

        const chunks = chunkText(content, CHUNK_SIZE, CHUNK_OVERLAP);
        const documents: LocalDocument[] = [];

        for (let i = 0; i < chunks.length; i++) {
          const chunk = chunks[i];
          const output = await extractor(chunk, { pooling: 'mean', normalize: true });
          const embedding = Array.from(output.data as Float32Array); // Ensure it's a JS array

          documents.push({
            id: `${file.path}-${i}`, // Unique ID for the chunk
            content: chunk,
            path: file.path,
            vector: embedding,
            mtime: fileMtime,
          });
        }
        if (documents.length > 0) {
            await addDocumentsToVectorStore(documents);
            newChunksAdded += documents.length;
        }
        // console.log(`Indexed ${file.path} with ${chunks.length} chunks.`);
        processedFileCount++;
        if (processedFileCount % 20 === 0) { // Update notice every 20 files
            new Notice(`Indexed ${processedFileCount}/${files.length} files...`);
        }

      } catch (fileError) {
        console.error(`Error processing file ${file.path}:`, fileError);
        new Notice(`Error processing ${file.path}. Check console.`);
      }
    }

    await saveVectorStore(app);
    const message = `Local indexing complete. Processed ${processedFileCount} files. Added/updated ${newChunksAdded} chunks.`;
    new Notice(message);
    console.log(message);

  } catch (e) {
    console.error('Error during local indexing:', e);
    new Notice('Local indexing failed. Check console for details.');
  }
}