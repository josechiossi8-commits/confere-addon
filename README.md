# Confere Add-on

Verificador **básico e local** de pacotes de Minecraft Bedrock (`.mcpack`/`.zip`). Feito como MVP simples para usar no navegador do celular ou computador.

## Usar

1. Baixe ou copie a pasta inteira do projeto para o aparelho.
2. Abra `index.html` no navegador.
3. Toque em **Escolher arquivo** e selecione o `.mcpack`.

Não precisa instalar pacote, conta ou extensão. A página e o JavaScript são arquivos locais. O pacote fica no aparelho: não há envio a servidor, upload, extração em disco ou execução de scripts do add-on. Se o navegador bloquear páginas locais ou não suportar `DecompressionStream("deflate-raw")`, a análise pode não funcionar; tente um navegador Chromium atualizado.

## O que verifica

- Se o arquivo é ZIP legível e tem `manifest.json` **na raiz**.
- JSON UTF-8 válido e campos básicos do manifest: `format_version`, `header`, `modules`, nome, tipo, UUIDs, versões e dependências informadas. Aceita versões em lista ou texto e dependências por UUID ou nome de módulo; estas checagens não cobrem todas as regras de cada versão do formato.
- UUID em forma canônica e duplicação dos UUIDs de header/módulos.
- Contagem e tamanho declarados dos arquivos, métodos de compressão suportados e caminhos ZIP suspeitos.
- Um aviso informativo quando não encontra algumas pastas comuns de recursos. Essas pastas não são exigidas para todo pacote.

Um resultado “BÁSICO OK” significa apenas que essas regras passaram; não é certificação ou garantia de que o addon funcionará.

## Limites e segurança

- Arquivo compactado: máximo **50 MiB**; até **500 entradas ZIP**; no máximo **10 MiB por arquivo** e **100 MiB descompactados no total**; `manifest.json` até **1 MiB**.
- ZIP dividido, ZIP64, itens criptografados e métodos de compressão diferentes de armazenado/deflate não são suportados.
- Só o manifest é descompactado e analisado; nenhum arquivo do addon é extraído para o dispositivo. Nomes inseguros, como caminhos com `..`, são recusados.
- Não valida CRC de todos os arquivos nem conteúdo/estrutura de cada textura, entidade ou script. Não executa nem audita scripts; não verifica versão do jogo, dependências dentro do Minecraft, compatibilidade, comportamento, assinatura ou malware. Não confie em addon desconhecido só por passar na análise.
- O processamento é local, mas isso não significa que o arquivo de origem seja seguro. Faça backup e use fontes confiáveis.

## Testes

Requer Node.js 18+ e Python 3 (só para rodar testes; nenhum deles é necessário para usar a página). Na pasta do projeto, rode:

```sh
python3 tests/generate_fixtures.py
node --test tests/*.test.mjs
```

Se tiver npm instalado, `npm test` faz os mesmos passos. O gerador cria pequenos `.mcpack` de exemplo com a biblioteca padrão do Python; os exemplos são artificiais e servem para teste estrutural, não são addons oficiais.

## Arquivos

- `index.html` — interface responsiva e estilos.
- `app.js` — interação com seletor de arquivo e tela de resultado.
- `validator.js` — análise ZIP e validação do manifest, sem bibliotecas externas.
- `tests/validator.test.mjs` — testes automatizados.
- `tests/generate_fixtures.py` — geração de pacotes de exemplo.
- `package.json` — atalho local para executar testes; sem dependências.
- `LICENSE` — licença MIT.

## Licença

MIT. Veja `LICENSE`.
