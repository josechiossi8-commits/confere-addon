import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import checker from "../validator.js";

const here = dirname(fileURLToPath(import.meta.url));
const fixture = async (name) => new Uint8Array(await readFile(join(here, "fixtures", name)));

test("abre pacote .mcpack real gerado com ZIP deflate e valida manifest válido", async () => {
  const result = await checker.analyzePack(await fixture("valid.mcpack"), "valid.mcpack");
  assert.equal(result.status, "ok");
  assert.equal(result.manifest.header.name, "Exemplo de Recursos");
  assert.equal(result.fileCount, 2);
  assert.equal(result.issues.length, 0);
});

test("JSON malformado é reportado sem derrubar o analisador", async () => {
  const result = await checker.analyzePack(await fixture("bad-json.mcpack"));
  assert.equal(result.status, "error");
  assert.match(result.issues[0].message, /JSON UTF-8 válido/);
});

test("UUID e versão inválidos são apontados", async () => {
  const result = await checker.analyzePack(await fixture("bad-fields.mcpack"));
  assert.equal(result.status, "error");
  assert.ok(result.issues.some((issue) => /header\.uuid/.test(issue.message)));
  assert.ok(result.issues.some((issue) => /modules\[0\]\.version/.test(issue.message)));
});

test("manifest dentro de subpasta não vale como manifest na raiz", async () => {
  const result = await checker.analyzePack(await fixture("nested-manifest.mcpack"));
  assert.equal(result.status, "error");
  assert.ok(result.issues.some((issue) => /na raiz/.test(issue.message)));
});

test("caminho de ZIP que tenta sair da pasta é recusado", async () => {
  const data = await fixture("traversal.mcpack");
  await assert.rejects(() => checker.analyzePack(data), /Caminho inseguro/);
});

test("ZIP sem manifest é informado", async () => {
  const result = await checker.analyzePack(await fixture("missing-manifest.mcpack"));
  assert.equal(result.status, "error");
  assert.ok(result.issues.some((issue) => /manifest\.json/.test(issue.message)));
});

test("bytes que não são ZIP são recusados com erro controlado", async () => {
  await assert.rejects(() => checker.analyzePack(new Uint8Array([1, 2, 3, 4])), /pequeno demais|diretório central/);
});

test("UUIDs repetidos também falham na validação do manifest", () => {
  const uuid = "8d79d5b8-83df-4d75-94d7-3d37a52b9190";
  const issues = checker.validateManifest({
    format_version: 2,
    header: { name: "Teste", uuid, version: [1, 0, 0] },
    modules: [{ type: "resources", uuid, version: [1, 0, 0] }],
  });
  assert.ok(issues.some((issue) => /UUID repetido/.test(issue.message)));
});

test('aceita dependência de módulo de script e versão em texto', () => {
  const manifest = {format_version: 2, header: {name: 'Teste', uuid: 'a2ebfba3-cdc6-4a63-bf0a-6f766e0ab4df', version: '1.0.0'}, modules: [{type:'script', uuid:'60fef5a9-982b-4cba-aeba-a5255095a0ab', version:'1.0.0'}], dependencies:[{module_name:'@minecraft/server', version:'2.0.0-beta'}]};
  assert.equal(checker.validateManifest(manifest).length, 0);
});
