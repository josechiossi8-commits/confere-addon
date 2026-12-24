(function (root) {
  "use strict";

  const LIMITS = Object.freeze({
    archiveBytes: 50 * 1024 * 1024,
    entries: 500,
    oneFileBytes: 10 * 1024 * 1024,
    expandedBytes: 100 * 1024 * 1024,
    manifestBytes: 1024 * 1024,
  });

  class PackError extends Error {
    constructor(message) {
      super(message);
      this.name = "PackError";
    }
  }

  function u16(bytes, offset) {
    return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint16(offset, true);
  }
  function u32(bytes, offset) {
    return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(offset, true);
  }

  function findEocd(bytes) {
    const start = Math.max(0, bytes.length - 22 - 65535);
    for (let i = bytes.length - 22; i >= start; i -= 1) {
      if (u32(bytes, i) === 0x06054b50) {
        const commentLength = u16(bytes, i + 20);
        if (i + 22 + commentLength === bytes.length) return i;
      }
    }
    throw new PackError("Não achei o diretório central do ZIP; arquivo incompleto ou inválido.");
  }

  function safePath(name) {
    if (!name || name.includes("\0") || name.startsWith("/") || name.startsWith("\\") || /^[a-zA-Z]:/.test(name)) return false;
    const parts = name.replace(/\\/g, "/").split("/");
    return !parts.some((part) => part === ".." || part === ".");
  }

  function parseDirectory(bytes) {
    if (!(bytes instanceof Uint8Array)) bytes = new Uint8Array(bytes);
    if (bytes.byteLength > LIMITS.archiveBytes) throw new PackError("O pacote passa do limite de 50 MiB.");
    if (bytes.byteLength < 22) throw new PackError("Arquivo pequeno demais para ser um ZIP válido.");

    const end = findEocd(bytes);
    const disk = u16(bytes, end + 4);
    const directoryDisk = u16(bytes, end + 6);
    const diskEntries = u16(bytes, end + 8);
    const entryCount = u16(bytes, end + 10);
    const directorySize = u32(bytes, end + 12);
    const directoryOffset = u32(bytes, end + 16);
    if (disk !== 0 || directoryDisk !== 0 || diskEntries !== entryCount) throw new PackError("ZIP dividido em partes não é suportado.");
    if (entryCount === 0xffff || directorySize === 0xffffffff || directoryOffset === 0xffffffff) throw new PackError("ZIP64 não é suportado neste verificador.");
    if (entryCount > LIMITS.entries) throw new PackError(`O pacote tem mais de ${LIMITS.entries} itens.`);
    if (directoryOffset + directorySize > end || directoryOffset > bytes.length) throw new PackError("Diretório ZIP fora dos limites do arquivo.");

    const decoder = new TextDecoder("utf-8", { fatal: false });
    const entries = [];
    const names = new Set();
    let cursor = directoryOffset;
    let expandedTotal = 0;

    for (let i = 0; i < entryCount; i += 1) {
      if (cursor + 46 > bytes.length || u32(bytes, cursor) !== 0x02014b50) throw new PackError("Entrada inválida no diretório ZIP.");
      const flags = u16(bytes, cursor + 8);
      const method = u16(bytes, cursor + 10);
      const compressedSize = u32(bytes, cursor + 20);
      const uncompressedSize = u32(bytes, cursor + 24);
      const nameLength = u16(bytes, cursor + 28);
      const extraLength = u16(bytes, cursor + 30);
      const commentLength = u16(bytes, cursor + 32);
      const localOffset = u32(bytes, cursor + 42);
      const next = cursor + 46 + nameLength + extraLength + commentLength;
      if (next > bytes.length) throw new PackError("Nome ou metadados de entrada truncados.");
      const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
      const isDirectory = name.endsWith("/");
      if (!safePath(name)) throw new PackError(`Caminho inseguro no ZIP: ${name || "(vazio)"}`);
      const key = name.replace(/\\/g, "/").toLowerCase();
      if (names.has(key)) throw new PackError(`Nome de arquivo repetido no ZIP: ${name}`);
      names.add(key);
      if (flags & 1) throw new PackError(`Entrada criptografada não pode ser verificada: ${name}`);
      if (method !== 0 && method !== 8) throw new PackError(`Método de compressão não suportado (${method}): ${name}`);
      if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localOffset === 0xffffffff) throw new PackError("Entrada ZIP64 não é suportada.");
      if (!isDirectory) {
        if (uncompressedSize > LIMITS.oneFileBytes) throw new PackError(`Um arquivo do pacote excede 10 MiB: ${name}`);
        expandedTotal += uncompressedSize;
        if (expandedTotal > LIMITS.expandedBytes) throw new PackError("O conteúdo descompactado passa do limite de 100 MiB.");
      }
      entries.push({ name, isDirectory, flags, method, compressedSize, uncompressedSize, localOffset });
      cursor = next;
    }
    if (cursor !== directoryOffset + directorySize) throw new PackError("Tamanho do diretório ZIP inconsistente.");
    return { bytes, entries, expandedTotal };
  }

  async function inflateEntry(zip, entry) {
    const { bytes } = zip;
    const offset = entry.localOffset;
    if (offset + 30 > bytes.length || u32(bytes, offset) !== 0x04034b50) throw new PackError(`Cabeçalho local inválido: ${entry.name}`);
    const localNameLength = u16(bytes, offset + 26);
    const localExtraLength = u16(bytes, offset + 28);
    const start = offset + 30 + localNameLength + localExtraLength;
    const finish = start + entry.compressedSize;
    if (finish > bytes.length || finish < start) throw new PackError(`Dados truncados: ${entry.name}`);
    const compressed = bytes.slice(start, finish);
    let output;
    try {
      if (entry.method === 0) output = compressed;
      else {
        if (typeof DecompressionStream === "undefined") throw new PackError("Este navegador não oferece descompactação ZIP deflate (deflate-raw).");
        const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
        const reader = stream.getReader();
        const chunks = [];
        let length = 0;
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          length += part.value.byteLength;
          if (length > entry.uncompressedSize || length > LIMITS.oneFileBytes) {
            await reader.cancel();
            throw new PackError(`Tamanho descompactado inconsistente ou acima do limite: ${entry.name}`);
          }
          chunks.push(part.value);
        }
        output = new Uint8Array(length);
        let position = 0;
        for (const chunk of chunks) { output.set(chunk, position); position += chunk.byteLength; }
      }
    } catch (error) {
      if (error instanceof PackError) throw error;
      throw new PackError(`Não consegui descompactar ${entry.name}: ${error.message || "formato inválido"}`);
    }
    if (output.byteLength !== entry.uncompressedSize) throw new PackError(`Tamanho descompactado não confere: ${entry.name}`);
    return output;
  }

  function addIssue(issues, severity, message) { issues.push({ severity, message }); }
  function isVersion(value) {
    return (Array.isArray(value) && value.length === 3 && value.every((part) => Number.isInteger(part) && part >= 0 && part <= 2147483647)) || (typeof value === "string" && /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(value));
  }
  function isUuid(value) {
    return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
  }

  function validateManifest(manifest) {
    const issues = [];
    if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
      addIssue(issues, "error", "manifest.json precisa conter um objeto JSON.");
      return issues;
    }
    if (!Number.isInteger(manifest.format_version) || manifest.format_version < 1) addIssue(issues, "error", "format_version ausente ou inválido (esperado inteiro positivo).");
    const header = manifest.header;
    if (!header || typeof header !== "object" || Array.isArray(header)) addIssue(issues, "error", "A propriedade header está ausente ou não é um objeto.");
    const modules = manifest.modules;
    if (!Array.isArray(modules) || modules.length === 0) addIssue(issues, "error", "modules precisa ser uma lista com pelo menos um módulo.");

    const ids = new Map();
    const checkUuid = (value, label) => {
      if (!isUuid(value)) addIssue(issues, "error", `${label}: UUID inválido ou ausente.`);
      else if (ids.has(value.toLowerCase())) addIssue(issues, "error", `${label}: UUID repetido (também usado em ${ids.get(value.toLowerCase())}).`);
      else ids.set(value.toLowerCase(), label);
    };
    if (header && typeof header === "object" && !Array.isArray(header)) {
      if (typeof header.name !== "string" || !header.name.trim()) addIssue(issues, "error", "header.name precisa ser um texto não vazio.");
      checkUuid(header.uuid, "header.uuid");
      if (!isVersion(header.version)) addIssue(issues, "error", "header.version precisa ter três inteiros não negativos, como [1, 0, 0].");
      if (header.min_engine_version !== undefined && !isVersion(header.min_engine_version)) addIssue(issues, "error", "header.min_engine_version precisa ter três inteiros não negativos.");
    }
    if (Array.isArray(modules)) {
      if (modules.length > 100) addIssue(issues, "warning", "O manifest tem mais de 100 módulos; confirme se isso é intencional.");
      modules.forEach((module, index) => {
        const label = `modules[${index}]`;
        if (!module || typeof module !== "object" || Array.isArray(module)) {
          addIssue(issues, "error", `${label} precisa ser um objeto.`);
          return;
        }
        if (typeof module.type !== "string" || !module.type.trim()) addIssue(issues, "error", `${label}.type ausente ou inválido.`);
        checkUuid(module.uuid, `${label}.uuid`);
        if (!isVersion(module.version)) addIssue(issues, "error", `${label}.version precisa ter três inteiros não negativos.`);
      });
    }
    if (manifest.dependencies !== undefined && !Array.isArray(manifest.dependencies)) addIssue(issues, "error", "dependencies precisa ser uma lista, quando informada.");
    if (Array.isArray(manifest.dependencies)) manifest.dependencies.forEach((dep, i) => {
      const hasUuid = dep && isUuid(dep.uuid);
      const hasName = dep && typeof dep.module_name === "string" && dep.module_name.trim();
      if (!dep || typeof dep !== "object" || (!hasUuid && !hasName) || (hasUuid && hasName)) addIssue(issues, "error", `dependencies[${i}] precisa de uuid válido ou module_name, não ambos.`);
      if (!dep || !isVersion(dep.version)) addIssue(issues, "error", `dependencies[${i}].version precisa ser uma versão válida, como [1, 0, 0] ou 1.0.0.`);
    });
    return issues;
  }

  async function analyzePack(input, filename = "pacote.mcpack") {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    const zip = parseDirectory(bytes);
    const files = zip.entries.filter((entry) => !entry.isDirectory);
    const manifestEntry = files.find((entry) => entry.name === "manifest.json");
    const result = {
      filename,
      archiveBytes: bytes.byteLength,
      fileCount: files.length,
      expandedBytes: zip.expandedTotal,
      status: "ok",
      issues: [],
      manifest: null,
    };
    if (!manifestEntry) {
      addIssue(result.issues, "error", "Não encontrei manifest.json na raiz do pacote.");
    } else if (manifestEntry.uncompressedSize > LIMITS.manifestBytes) {
      addIssue(result.issues, "error", "manifest.json excede o limite de 1 MiB.");
    } else {
      try {
        const manifestBytes = await inflateEntry(zip, manifestEntry);
        const text = new TextDecoder("utf-8", { fatal: true }).decode(manifestBytes);
        result.manifest = JSON.parse(text);
        result.issues.push(...validateManifest(result.manifest));
      } catch (error) {
        addIssue(result.issues, "error", error instanceof PackError ? error.message : `manifest.json não é JSON UTF-8 válido: ${error.message}`);
      }
    }
    if (!files.some((entry) => entry.name.startsWith("textures/") || entry.name.startsWith("entities/") || entry.name.startsWith("blocks/"))) {
      addIssue(result.issues, "warning", "Não achei arquivos nas pastas comuns textures/, entities/ ou blocks/; isso não é obrigatório para todo addon.");
    }
    result.status = result.issues.some((issue) => issue.severity === "error") ? "error" : result.issues.some((issue) => issue.severity === "warning") ? "warning" : "ok";
    return result;
  }

  const api = { LIMITS, PackError, parseDirectory, validateManifest, analyzePack };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.AddonCheck = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
