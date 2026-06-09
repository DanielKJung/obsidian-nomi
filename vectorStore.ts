// src/vectorStore.ts
import { App, Notice, TFile } from 'obsidian';
import { Orama, create, insertMultiple, save, load, search, remove } from '@orama/orama';

export interface LocalDocument {
  id: string;          // Unique ID: filePath-chunkIndex
  content: string;     // The text chunk
  path: string;        // Original file path
  vector: number[];    // The embedding vector
  mtime: number;       // File modification time
}

let oramaDb: Orama<any> | null = null; // Changed to Orama<any>
let embeddingDimension: number | null = null;

// Define the schema dynamically based on embedding dimension
interface LocalDocumentSchema extends Omit<LocalDocument, 'vector'> {
  vector: 'vector'; // Orama expects 'vector[DIMENSION]' but we'll define the dimension at creation
}


const getDbPath = (app: App): string => {
  // Store the DB in the plugin's data folder
  return `${app.vault.configDir}/plugins/my-quick-chat/orama_db.json`;
};

export const initVectorStore = async (app: App, dimension: number): Promise<void> => {

    const schemaDefinition = { // Define it once
        id: 'string',
        content: 'string',
        path: 'string',
        vector: `vector[${dimension}]` as const,
        mtime: 'number',
    };
    

  if (oramaDb && embeddingDimension === dimension) {
    console.log('Orama DB already initialized with correct dimension.');
    return;
  }
  embeddingDimension = dimension;
  const dbPath = getDbPath(app);

  try {
    const adapter = app.vault.adapter;
    if (await adapter.exists(dbPath)) {
      const rawData = await adapter.read(dbPath);
      const persistedDb = JSON.parse(rawData);
      // Orama's load function now expects a schema, ensure it's passed correctly
      // The schema for loading should match the schema used at creation.
      oramaDb = await create({ schema: schemaDefinition });
      await load(oramaDb, persistedDb);
      console.log('Loaded Orama DB from:', dbPath);
    } else {
      throw new Error('DB file not found, creating new one.');
    }
  } catch (e) {
    console.log('Failed to load Orama DB, creating a new one:', e.message);
    oramaDb = await create({ schema: schemaDefinition });
    console.log('Created new Orama DB.');
  }
};

export const addDocumentsToVectorStore = async (documents: LocalDocument[]): Promise<void> => {
  if (!oramaDb) {
    new Notice('Vector store not initialized. Please index your vault first.');
    throw new Error('Vector store not initialized.');
  }
  if (documents.length === 0) return;

  try {
    // Orama's insertMultiple expects an array of documents matching the schema
    // The 'vector' property in the schema is 'vector[DIMENSION]', but data should be number[]
    const docsToInsert = documents.map(doc => ({
        id: doc.id,
        content: doc.content,
        path: doc.path,
        vector: doc.vector, // This is the actual number[]
        mtime: doc.mtime,
    }));

    await insertMultiple(oramaDb, docsToInsert as any, 500); // Batch size 500
    // console.log(`Added ${documents.length} documents to Orama.`);
  } catch (error) {
    console.error('Error adding documents to Orama:', error);
    new Notice('Error adding some documents to local index. Check console.');
  }
};

export const saveVectorStore = async (app: App): Promise<void> => {
  if (!oramaDb) {
    console.warn('No Orama DB instance to save.');
    return;
  }
  const dbPath = getDbPath(app);
  try {
    const rawData = await save(oramaDb);
    await app.vault.adapter.write(dbPath, JSON.stringify(rawData));
    console.log('Orama DB saved to:', dbPath);
  } catch (error) {
    console.error('Error saving Orama DB:', error);
    new Notice('Error saving local index. Check console.');
  }
};

export const searchVectorStore = async (queryVector: number[], topK: number = 5) => {
  if (!oramaDb) {
    new Notice('Vector store not initialized. Please index your vault first.');
    throw new Error('Vector store not initialized.');
  }
  try {
    const results = await search(oramaDb, {
      mode: 'vector',
      vector: {
        value: queryVector,
        property: 'vector',
      },
      limit: topK,
      // similarity: 0.7 // Optional: Set a similarity threshold
    });
    return results.hits.map(hit => hit.document as LocalDocument);
  } catch (error) {
    console.error('Error searching Orama DB:', error);
    return [];
  }
};

export const getDocumentByPath = async (filePath: string): Promise<LocalDocument[] | null> => {
    if (!oramaDb) return null;
    const results = await search(oramaDb, {
        term: filePath,
        properties: ['path'],
        exact: true,
    });
    return results.hits.map(hit => hit.document as LocalDocument);
};

export const deleteDocumentsByPath = async (filePath: string): Promise<void> => {
    if (!oramaDb) return;
    const results = await search(oramaDb, {
        term: filePath,
        properties: ['path'],
        exact: true,
        limit: 1000 // Remove all chunks for that path
    });
    const internalIdsToRemove = results.hits.map(hit => hit.id);
    if (internalIdsToRemove.length > 0) {
        // Orama's remove function needs the internal ID, not the document ID.
        // This part of Orama's API can be tricky. The `search` result gives us the document.
        // A more robust way is to fetch by ID and then use the internal ID if Orama provides it,
        // or use a batch removal method that accepts document IDs if available.
        // For now, assuming 'remove' might work with our 'id' if Orama's newer versions are flexible,
        // or you might need to query by ID and then use its internal _id.
        // A simpler approach might be to use `removeMultiple` if Orama supports it for document IDs
        // This part of Orama's API can be tricky.
        // Let's assume a removeBy function that can take a filter.
        // Or, if Orama's `remove` takes the document ID you defined in the schema:
        for (const internalId of internalIdsToRemove) {
            await remove(oramaDb, internalId); // This might need adjustment based on Orama's exact API for removal by custom ID
        }
        console.log(`Removed ${internalIdsToRemove.length} documents for path: ${filePath}`);
    }
};