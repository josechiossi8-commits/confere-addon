(function () {
  "use strict";
  const input = document.getElementById("pack-file");
  const panel = document.getElementById("result");
  const liveStatus = document.getElementById("status");
  const badge = document.getElementById("badge");
  const facts = document.getElementById("facts");
  const issues = document.getElementById("issues");

  function formatBytes(value) {
    if (value < 1024) return `${value} bytes`;
    if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KiB`;
    return `${(value / 1024 / 1024).toFixed(2)} MiB`;
  }
  function showError(message, filename) {
    panel.classList.remove("hidden");
    document.getElementById("result-title").textContent = filename || "Não deu pra verificar";
    badge.className = "badge error";
    badge.textContent = "ERRO";
    facts.replaceChildren();
    issues.replaceChildren();
    const li = document.createElement("li");
    li.className = "error";
    li.textContent = message;
    issues.append(li);
    liveStatus.textContent = message;
  }
  function render(result) {
    panel.classList.remove("hidden");
    const name = result.manifest && result.manifest.header && result.manifest.header.name;
    document.getElementById("result-title").textContent = typeof name === "string" && name ? name : result.filename;
    badge.className = `badge ${result.status}`;
    badge.textContent = result.status === "ok" ? "BÁSICO OK" : result.status === "warning" ? "OK COM AVISO" : "PROBLEMAS";
    facts.replaceChildren();
    const rows = [
      ["Arquivo", result.filename],
      ["Tamanho", formatBytes(result.archiveBytes)],
      ["Arquivos", String(result.fileCount)],
      ["Tamanho descompactado", formatBytes(result.expandedBytes)],
    ];
    if (result.manifest && result.manifest.header) rows.push(["Versão do pacote", Array.isArray(result.manifest.header.version) ? result.manifest.header.version.join(".") : "não informada"]);
    for (const [label, value] of rows) {
      const dt = document.createElement("dt"); dt.textContent = label;
      const dd = document.createElement("dd"); dd.textContent = value;
      facts.append(dt, dd);
    }
    issues.replaceChildren();
    if (result.issues.length === 0) {
      const li = document.createElement("li"); li.className = "empty"; li.textContent = "Manifest na raiz, JSON, UUIDs e versões passaram nas checagens básicas."; issues.append(li);
    } else {
      for (const issue of result.issues) {
        const li = document.createElement("li"); li.className = issue.severity; li.textContent = `${issue.severity === "error" ? "Erro" : "Aviso"}: ${issue.message}`; issues.append(li);
      }
    }
    liveStatus.textContent = `Verificação concluída: ${badge.textContent}.`;
  }

  input.addEventListener("change", async () => {
    const file = input.files && input.files[0];
    if (!file) return;
    panel.classList.add("hidden");
    liveStatus.textContent = "Lendo pacote localmente…";
    try {
      if (!/\.(mcpack|zip)$/i.test(file.name)) throw new Error("Selecione um arquivo .mcpack ou .zip.");
      if (file.size > AddonCheck.LIMITS.archiveBytes) throw new Error("O pacote passa do limite de 50 MiB.");
      const result = await AddonCheck.analyzePack(await file.arrayBuffer(), file.name);
      render(result);
    } catch (error) {
      showError(error.message || "Falha inesperada ao analisar o pacote.", file.name);
    }
  });
})();
