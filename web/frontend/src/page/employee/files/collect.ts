// Gathering what the user picked or dropped into a list of files, each with
// its path relative to where it is dropped (a dropped folder keeps its own
// name and inside structure).

export interface PickedFile {
  rel: string
  file: File
}

export interface Picked {
  files: PickedFile[]
  // folders with nothing in them: created on their own (createFolder)
  folders: string[]
  // entries the browser could not read (e.g. no permission)
  unreadable: string[]
}

// <input type="file" multiple> or <input type="file" webkitdirectory>: a
// folder pick gives each file its webkitRelativePath ("folder/sub/a.txt");
// empty folders are not reported by browsers there
export function fromInput(list: FileList | null): Picked {
  const files = Array.from(list ?? []).map((file) => ({ rel: file.webkitRelativePath || file.name, file }))
  return { files, folders: [], unreadable: [] }
}

function fileOf(entry: FileSystemFileEntry): Promise<File> {
  return new Promise((resolve, reject) => entry.file(resolve, reject))
}

function readBatch(reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> {
  return new Promise((resolve, reject) => reader.readEntries(resolve, reject))
}

// readEntries gives a folder's entries in batches (about 100 at a time in
// Chrome): call it until it answers an empty batch
async function readAll(directory: FileSystemDirectoryEntry): Promise<FileSystemEntry[]> {
  const reader = directory.createReader()
  const all: FileSystemEntry[] = []
  for (;;) {
    const batch = await readBatch(reader)
    if (batch.length === 0) return all
    all.push(...batch)
  }
}

async function walk(entry: FileSystemEntry, prefix: string, out: Picked): Promise<void> {
  const rel = prefix ? `${prefix}/${entry.name}` : entry.name
  try {
    if (entry.isFile) {
      out.files.push({ rel, file: await fileOf(entry as FileSystemFileEntry) })
    } else if (entry.isDirectory) {
      const children = await readAll(entry as FileSystemDirectoryEntry)
      if (children.length === 0) out.folders.push(rel)
      for (const child of children) await walk(child, rel, out)
    }
  } catch {
    out.unreadable.push(rel)
  }
}

// A drop: files and whole folders (webkitGetAsEntry, read level by level).
// The entries are taken synchronously, while the drop event lasts; the
// DataTransfer is emptied after it.
export function fromDrop(data: DataTransfer): Promise<Picked> {
  const entries: FileSystemEntry[] = []
  const loose: File[] = []
  const items = Array.from(data.items ?? [])
  if (items.length === 0) {
    loose.push(...Array.from(data.files ?? []))
  }
  for (const item of items) {
    if (item.kind !== 'file') continue
    const entry = typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null
    if (entry) {
      entries.push(entry)
    } else {
      const file = item.getAsFile()
      if (file) loose.push(file)
    }
  }
  return (async () => {
    const out: Picked = { files: loose.map((file) => ({ rel: file.name, file })), folders: [], unreadable: [] }
    for (const entry of entries) await walk(entry, '', out)
    return out
  })()
}

// a drag that carries files (not text or a link from the page)
export function hasFiles(data: DataTransfer | null): boolean {
  return !!data && Array.from(data.types ?? []).includes('Files')
}
