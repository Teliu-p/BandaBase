import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import vm from "node:vm";
import { resolve, join } from "node:path";

const root = resolve(".");
const srcDir = join(root, "src");
const indexPath = join(root, "index.html");

function collectJavaScriptFiles(dir) {
  return readdirSync(dir, { withFileTypes: true })
    .flatMap(entry => {
      const path = join(dir, entry.name);

      if (entry.isDirectory()) {
        return collectJavaScriptFiles(path);
      }

      return entry.isFile() && entry.name.endsWith(".js")
        ? [path]
        : [];
    })
    .sort();
}

function scriptTagFor(source) {
  return '<script src="' + source;
}

function assertScriptLoadedOnce(scriptSources, source) {
  assert.equal(
    scriptSources.filter(item => item === source).length,
    1,
    source + " debe cargarse exactamente una vez."
  );
}

function assertScriptBefore(html, before, after) {
  const beforePosition = html.indexOf(scriptTagFor(before));
  const afterPosition = html.indexOf(scriptTagFor(after));

  assert.ok(
    beforePosition >= 0 &&
    afterPosition > beforePosition,
    before + " debe cargarse antes de " + after + "."
  );
}

const jsFiles = collectJavaScriptFiles(srcDir);

assert.ok(
  jsFiles.length > 0,
  "No se encontraron archivos JavaScript en src/."
);

const appStateSource = readFileSync(
  join(srcDir, "app-state.js"),
  "utf8"
);

assert.match(
  appStateSource,
  /persistSession:\s*true/,
  "Supabase Auth debe persistir la sesión en el cliente."
);
assert.match(
  appStateSource,
  /autoRefreshToken:\s*true/,
  "Supabase Auth debe refrescar automáticamente la sesión."
);

for (const file of jsFiles) {
  execFileSync(process.execPath, ["--check", file], {
    stdio: "inherit"
  });
}

const materialsViewSource = readFileSync(
  join(srcDir, "materials-view.js"),
  "utf8"
);
const commentsViewSource = readFileSync(
  join(srcDir, "comments-view.js"),
  "utf8"
);

assert.match(
  materialsViewSource,
  /data-material-audio-play[\s\S]*getAttachmentAccessUrl\("material_attachments"[\s\S]*player\.src\s*=\s*audioUrl/,
  "Materiales debe resolver la URL del audio solo desde la acción explícita de reproducir."
);
assert.match(
  commentsViewSource,
  /data-comment-audio-load[\s\S]*getAttachmentAccessUrl\("comment_attachments"[\s\S]*player\.src\s*=\s*audioUrl/,
  "Comentarios debe resolver la URL del audio solo desde la acción explícita de reproducir."
);

const renderCommentsStart = commentsViewSource.indexOf("function renderComments() {");
const renderCommentsEnd = commentsViewSource.indexOf("\n\nasync function loadComments", renderCommentsStart);
assert.ok(
  renderCommentsStart >= 0 && renderCommentsEnd > renderCommentsStart,
  "Debe existir la función renderComments para probar el renderizado de comentarios."
);
const renderCommentsFunctionSource = commentsViewSource.slice(
  renderCommentsStart,
  renderCommentsEnd
);

function renderSongCommentsForPermissionTest({ currentUserId, commentUserId, isAdmin = false }) {
  const list = { innerHTML: "" };
  const testContext = {
    currentComments: [{
      id: "comment-test",
      user_id: commentUserId,
      created_at: "2026-10-10T12:00:00.000Z",
      blocks: [{ block_type: "text", content: "Comentario de prueba" }]
    }],
    currentUser: { id: currentUserId },
    commentProfilesMap: {},
    document: {
      getElementById(id) {
        return id === "commentsList" ? list : null;
      }
    },
    window: { bandabaseIsAdmin: () => isAdmin },
    escapeHtml(value) {
      return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      })[character]);
    },
    getCommentAuthorNameFromMap: () => "Usuario de prueba",
    formatCommentDate: () => "10/10/2026",
    renderCommentBlocks: () => '<div class="comment-view-text">Comentario de prueba</div>',
    bindSongCommentEvents: () => {},
    bindCommentAttachmentEvents: () => {}
  };

  vm.runInNewContext(
    renderCommentsFunctionSource +
      "\nglobalThis.__testRenderComments = renderComments;",
    testContext,
    { filename: "src/comments-view.js#renderComments" }
  );
  testContext.__testRenderComments();
  return list.innerHTML;
}

const ownerCommentHtml = renderSongCommentsForPermissionTest({
  currentUserId: "user-1",
  commentUserId: "user-1"
});
assert.match(ownerCommentHtml, /data-edit-comment="comment-test"/);
assert.match(ownerCommentHtml, /data-delete-comment="comment-test"/);
assert.match(ownerCommentHtml, /data-context-delete="songComment"/);

const otherUserCommentHtml = renderSongCommentsForPermissionTest({
  currentUserId: "user-1",
  commentUserId: "user-2"
});
assert.doesNotMatch(otherUserCommentHtml, /data-edit-comment|data-delete-comment|data-context-delete=/);

const adminCommentHtml = renderSongCommentsForPermissionTest({
  currentUserId: "admin-1",
  commentUserId: "user-2",
  isAdmin: true
});
assert.match(adminCommentHtml, /data-edit-comment="comment-test"/);
assert.match(adminCommentHtml, /data-delete-comment="comment-test"/);
assert.match(adminCommentHtml, /data-context-delete="songComment"/);
assert.doesNotMatch(
  materialsViewSource + commentsViewSource,
  /preload="metadata"|hydrate(?:Material|Comment)AudioPlayers/,
  "La carga anticipada de metadatos y las funciones de hidratación automática deben desaparecer."
);

const proposalsViewSource = readFileSync(
  join(srcDir, "proposals-view.js"),
  "utf8"
);
const proposalsContentSource = readFileSync(
  join(srcDir, "proposals-content.js"),
  "utf8"
);

assert.doesNotMatch(
  proposalsViewSource,
  /createSignedUrls\s*\(/,
  "Propuestas no debe generar de antemano URLs para todos los archivos."
);
assert.match(
  proposalsViewSource,
  /querySelectorAll\([\s\S]{0,100}\[data-open-proposal-attachment\][\s\S]*getAttachmentAccessUrl\(\s*"proposal_attachments"/,
  "Propuestas debe resolver la URL desde la acción explícita de abrir un archivo."
);
assert.match(
  proposalsContentSource,
  /data-open-proposal-attachment/,
  "Los adjuntos de archivos de Propuestas deben presentar un control para abrirlos bajo demanda."
);

const audioServerConfigSource = readFileSync(
  join(srcDir, "audio-server-config.js"),
  "utf8"
);
const attachmentAccessSource = readFileSync(
  join(srcDir, "attachment-access.js"),
  "utf8"
);
const audioServerConfigContext = { window: {} };
vm.runInNewContext(
  audioServerConfigSource,
  audioServerConfigContext,
  { filename: "src/audio-server-config.js#tests" }
);
assert.equal(
  audioServerConfigContext.window.BANDABASE_AUDIO_SERVER_URL,
  "https://laptop-2pepu3jl.tail831d95.ts.net",
  "La configuración debe apuntar al hostname HTTPS vigente de Funnel."
);
assert.match(
  attachmentAccessSource,
  /response\.status === 409/,
  "Los adjuntos que todavía no están en la biblioteca local deben seguir usando Supabase Storage."
);
assert.match(
  attachmentAccessSource,
  /Authorization.*Bearer/,
  "Las solicitudes locales deben llevar la sesión autenticada del usuario."
);
assertScriptBefore(
  readFileSync(indexPath, "utf8"),
  "src/app-state.js",
  "src/audio-server-config.js"
);
assertScriptBefore(
  readFileSync(indexPath, "utf8"),
  "src/audio-server-config.js",
  "src/attachment-access.js"
);
assertScriptBefore(
  readFileSync(indexPath, "utf8"),
  "src/app-state.js",
  "src/attachment-access.js"
);
assertScriptBefore(
  readFileSync(indexPath, "utf8"),
  "src/attachment-access.js",
  "src/materials-data.js"
);

async function runAttachmentAccessRegressionTests() {
  const fetchCalls = [];
  const storageCalls = [];
  let fetchBehavior = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ url: "/api/media/local-ticket" })
  });

  const testContext = {
    URL,
    AbortController,
    setTimeout,
    clearTimeout,
    window: audioServerConfigContext.window,
    supabaseClient: {
      auth: {
        getSession: async () => ({
          data: { session: { access_token: "test-access-token" } },
          error: null
        })
      },
      storage: {
        from(bucket) {
          return {
            createSignedUrl: async (...args) => {
              storageCalls.push({ bucket, args });
              return {
                data: { signedUrl: "https://storage.example.test/signed" },
                error: null
              };
            }
          };
        }
      }
    },
    fetch: async (url, options) => {
      fetchCalls.push({ url, options });
      return fetchBehavior(url, options);
    }
  };

  vm.runInNewContext(
    attachmentAccessSource + "\nglobalThis.__testExports = { getAttachmentAccessUrl, getMaterialFileMimeType, isMaterialAudioFile, getLocalMaterialAudioUploadSizeError, uploadLocalMaterialAudio, deleteLocalMaterialAttachment };",
    testContext,
    { filename: "src/attachment-access.js#tests" }
  );

  const {
    getAttachmentAccessUrl,
    getMaterialFileMimeType,
    isMaterialAudioFile,
    getLocalMaterialAudioUploadSizeError,
    uploadLocalMaterialAudio,
    deleteLocalMaterialAttachment
  } = testContext.__testExports;
  const audioAttachment = {
    id: "11111111-2222-4333-8444-555555555555",
    storage_path: "private/song.flac",
    mime_type: "audio/flac",
    name: "song.flac"
  };

  const localUrl = await getAttachmentAccessUrl(
    "material_attachments",
    audioAttachment
  );
  assert.equal(
    localUrl,
    "https://laptop-2pepu3jl.tail831d95.ts.net/api/media/local-ticket",
    "Un audio presente en la biblioteca debe usar el ticket local."
  );
  assert.equal(fetchCalls.length, 1);
  assert.equal(fetchCalls[0].url, "https://laptop-2pepu3jl.tail831d95.ts.net/api/ticket");
  assert.equal(fetchCalls[0].options.headers.Authorization, "Bearer test-access-token");
  assert.deepEqual(
    JSON.parse(fetchCalls[0].options.body),
    {
      table: "material_attachments",
      attachment_id: audioAttachment.id,
      download: false
    }
  );
  assert.equal(storageCalls.length, 0);

  fetchBehavior = async () => ({
    ok: false,
    status: 409,
    json: async () => ({ error: "No está en la biblioteca local." })
  });
  const fallbackUrl = await getAttachmentAccessUrl(
    "comment_attachments",
    audioAttachment,
    { download: true }
  );
  assert.equal(
    fallbackUrl,
    "https://storage.example.test/signed",
    "Un audio no copiado localmente debe conservar el fallback a Storage."
  );
  assert.equal(storageCalls.length, 1);
  assert.equal(storageCalls[0].bucket, "materials");
  assert.equal(storageCalls[0].args[0], audioAttachment.storage_path);
  assert.equal(storageCalls[0].args[2].download, audioAttachment.name);
  assert.equal(
    JSON.parse(fetchCalls[1].options.body).table,
    "comment_attachments"
  );
  assert.equal(JSON.parse(fetchCalls[1].options.body).download, true);

  const previousFetchCount = fetchCalls.length;
  const materialNonAudioUrl = await getAttachmentAccessUrl(
    "material_attachments",
    {
      id: audioAttachment.id,
      storage_path: "private/material-document.pdf",
      mime_type: "application/pdf",
      name: "document.pdf"
    }
  );
  assert.equal(materialNonAudioUrl, "https://storage.example.test/signed");
  assert.equal(
    fetchCalls.length,
    previousFetchCount,
    "Los archivos que no son audio de Materiales deben conservar Storage."
  );

  const nonAudioUrl = await getAttachmentAccessUrl(
    "proposal_attachments",
    {
      id: audioAttachment.id,
      storage_path: "private/document.pdf",
      mime_type: "application/pdf",
      file_name: "document.pdf"
    }
  );
  assert.equal(nonAudioUrl, "https://storage.example.test/signed");
  assert.equal(
    fetchCalls.length,
    previousFetchCount,
    "Los adjuntos que no son audio deben conservar su apertura directa desde Storage."
  );

  fetchBehavior = async () => ({
    ok: false,
    status: 403,
    json: async () => ({ error: "El usuario no tiene permiso." })
  });
  const previousStorageCount = storageCalls.length;
  await assert.rejects(
    getAttachmentAccessUrl("material_attachments", audioAttachment),
    /El usuario no tiene permiso/,
    "Un rechazo de autorización local debe mostrarse y no convertirse en un fallback silencioso."
  );
  assert.equal(storageCalls.length, previousStorageCount);

  fetchBehavior = async () => ({
    ok: false,
    status: 409,
    json: async () => ({ error: "No está en la biblioteca local." })
  });
  await assert.rejects(
    getAttachmentAccessUrl("material_attachments", audioAttachment),
    /todavía no está copiado a la biblioteca local/,
    "Un audio antiguo sin copia local no debe recuperar el objeto de Storage."
  );
  assert.equal(
    storageCalls.length,
    previousStorageCount,
    "HTTP 409 para Materiales tampoco debe consultar Storage."
  );

  for (const status of [500, 502, 503, 504]) {
    fetchBehavior = async () => ({
      ok: false,
      status,
      json: async () => ({ error: "El servidor local no está disponible." })
    });
    await assert.rejects(
      getAttachmentAccessUrl("material_attachments", audioAttachment),
      /únicamente en la biblioteca local/,
      "Un HTTP " + status + " no debe habilitar el fallback a Storage para Materiales."
    );
  }
  assert.equal(
    storageCalls.length,
    previousStorageCount,
    "Los audios de Materiales no deben consultar Storage ante HTTP 5xx."
  );

  let recoveredNetworkCalls = 0;
  fetchBehavior = async () => {
    recoveredNetworkCalls += 1;
    if (recoveredNetworkCalls === 1) {
      throw new TypeError("Corte momentáneo de conexión");
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ url: "/api/media/recovered-ticket" })
    };
  };
  const recoveredNetworkUrl = await getAttachmentAccessUrl(
    "material_attachments",
    audioAttachment
  );
  assert.equal(
    recoveredNetworkUrl,
    "https://laptop-2pepu3jl.tail831d95.ts.net/api/media/recovered-ticket",
    "Una desconexión transitoria debe recuperarse con un único reintento."
  );
  assert.equal(recoveredNetworkCalls, 2);
  assert.equal(storageCalls.length, previousStorageCount);

  let recoveredServerCalls = 0;
  fetchBehavior = async () => {
    recoveredServerCalls += 1;
    if (recoveredServerCalls === 1) {
      return {
        ok: false,
        status: 503,
        body: { cancel: async () => {} },
        json: async () => ({ error: "Funnel momentáneamente no disponible." })
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ url: "/api/media/recovered-after-503" })
    };
  };
  const recoveredServerUrl = await getAttachmentAccessUrl(
    "material_attachments",
    audioAttachment
  );
  assert.equal(
    recoveredServerUrl,
    "https://laptop-2pepu3jl.tail831d95.ts.net/api/media/recovered-after-503"
  );
  assert.equal(recoveredServerCalls, 2);
  assert.equal(storageCalls.length, previousStorageCount);

  let failedNetworkCalls = 0;
  fetchBehavior = async () => {
    failedNetworkCalls += 1;
    throw new TypeError("Servidor local no disponible");
  };
  await assert.rejects(
    getAttachmentAccessUrl("material_attachments", audioAttachment),
    /únicamente en la biblioteca local/,
    "Dos fallos consecutivos deben terminar con un error visible, sin recurrir a Storage."
  );
  assert.equal(failedNetworkCalls, 2);
  assert.equal(storageCalls.length, previousStorageCount);

  fetchBehavior = async () => ({
    ok: false,
    status: 503,
    json: async () => ({ error: "Servidor local no disponible." })
  });
  const commentFallback = await getAttachmentAccessUrl(
    "comment_attachments",
    audioAttachment
  );
  assert.equal(commentFallback, "https://storage.example.test/signed");
  assert.equal(
    storageCalls.length,
    previousStorageCount + 1,
    "Los audios de Comentarios deben conservar el fallback a Storage."
  );

  assert.equal(
    getMaterialFileMimeType({ name: "ensayo.FLAC", type: "application/octet-stream" }),
    "audio/flac",
    "La extensión FLAC debe recuperar el MIME de audio cuando el navegador no lo informa."
  );
  assert.equal(isMaterialAudioFile({ name: "prueba.wav", type: "" }), true);
  assert.equal(
    getLocalMaterialAudioUploadSizeError({ size: 1024 * 1024 * 1024 + 1 }),
    "El audio supera el límite de 1 GiB por archivo de la biblioteca local."
  );
  assert.equal(getLocalMaterialAudioUploadSizeError({ size: 1024 }), null);

  const uploadFile = { name: "prueba.flac", type: "audio/flac", size: 12 };
  fetchBehavior = async (url, options) => ({
    ok: true,
    status: 201,
    json: async () => ({ ok: true, attachment_id: "audio-1", bytes: uploadFile.size })
  });
  const uploadResult = await uploadLocalMaterialAudio("audio-1", uploadFile, "audio/flac");
  assert.equal(uploadResult.ok, true);
  const uploadCall = fetchCalls.at(-1);
  assert.match(uploadCall.url, /\/api\/upload\/audio-1$/);
  assert.equal(uploadCall.options.method, "POST");
  assert.equal(uploadCall.options.headers.Authorization, "Bearer test-access-token");
  assert.equal(uploadCall.options.headers["Content-Type"], "audio/flac");
  assert.equal(uploadCall.options.body, uploadFile);

  fetchBehavior = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ deleted: true, local_file_deleted: true })
  });
  const deletion = await deleteLocalMaterialAttachment("audio-1");
  assert.equal(deletion.deleted, true);
  assert.match(fetchCalls.at(-1).url, /\/api\/delete\/audio-1$/);
  assert.equal(fetchCalls.at(-1).options.method, "POST");

  await assert.rejects(
    getAttachmentAccessUrl("unsupported_table", audioAttachment),
    /Tipo de adjunto no admitido/,
    "El resolver debe limitar las tablas a los tres tipos de adjuntos admitidos."
  );
}

await runAttachmentAccessRegressionTests();

const html = readFileSync(indexPath, "utf8");
const styles = readFileSync(join(root, "src", "styles.css"), "utf8");
assert.match(
  styles,
  /\.color-picker\.is-open \.color-palette\s*\{\s*display:\s*grid;/,
  "La gama de colores debe permanecer oculta hasta que se abra el selector."
);


assert.match(
  html,
  /<form id="songDetailForm">\s*<div class="form-grid song-detail-grid">/,
  "El formulario de canción debe tener una grilla responsive dedicada."
);
assert.match(
  styles,
  /\.song-detail-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)[^}]*grid-template-areas:[^}]*"title title"[^}]*"duration bpm"[^}]*"artist artist"[^}]*"genre meter"/s,
  "En móvil, el formulario debe distribuir los campos en dos columnas cómodas."
);

assert.match(
  styles,
  /@media\s*\(orientation:\s*portrait\)[\s\S]*?grid-template-areas:\s*"title title"\s*"artist artist"\s*"genre genre"\s*"duration bpm"\s*"meter meter"/,
  "En móvil vertical, los campos deben seguir el orden Título, Artista, Género, Duración, BPM y Métrica."
);


assert.match(
  html,
  /^---\s+layout:\s*null\s+---/,
  "index.html debe procesarse con Jekyll para recibir el hash del commit publicado."
);
assert.match(
  html,
  /<meta name="bandabase-build" content="\{\{ site\.github\.build_revision \}\}">/,
  "index.html debe exponer el hash de la versión publicada."
);
assert.match(
  html,
  /src\/app-update\.js\?v=\{\{ site\.github\.build_revision \}\}/,
  "El comprobador de actualizaciones también debe cambiar de URL en cada commit."
);
assert.match(
  html,
  /src\/styles\.css\?v=\{\{ site\.github\.build_revision \}\}/,
  "La hoja de estilos debe tener una URL distinta por versión."
);

const versionJson = readFileSync(join(root, "version.json"), "utf8");
assert.match(
  versionJson,
  /"build_revision"\s*:\s*"\{\{ site\.github\.build_revision \}\}"/,
  "version.json debe publicar el hash del commit mediante Jekyll."
);

assertScriptBefore(
  html,
  "src/app-update-state.js",
  "src/app-update.js"
);

const {
  shouldSilentlyRefreshKnownBuild
} = loadPureFunctions(
  "src/app-update-state.js",
  ["shouldSilentlyRefreshKnownBuild"]
);

assert.equal(
  shouldSilentlyRefreshKnownBuild("1111111", "2222222", "2222222", false),
  true,
  "Si el móvil abrió HTML antiguo pero la versión publicada es la ya confirmada, debe actualizar en silencio."
);

assert.equal(
  shouldSilentlyRefreshKnownBuild("1111111", "3333333", "2222222", false),
  false,
  "Una versión publicada distinta de la última confirmada debe seguir notificándose como actualización real."
);

assert.equal(
  shouldSilentlyRefreshKnownBuild("1111111", "2222222", "2222222", true),
  false,
  "Después de un intento de recarga con la URL anti-caché, no debe iniciar un bucle automático infinito."
);

const appUpdateSource = readFileSync(
  join(srcDir, "app-update.js"),
  "utf8"
);

assert.match(
  appUpdateSource,
  /bandabase:last-confirmed-build/,
  "El detector debe recordar la última versión confirmada entre aperturas del navegador móvil."
);

assert.match(
  appUpdateSource,
  /deployedBuild === currentBuild[\s\S]*?rememberConfirmedBuild\(currentBuild\)/,
  "Al confirmar que el HTML coincide con la versión publicada, debe guardar ese hash como conocido."
);

assert.match(
  appUpdateSource,
  /forcedReloadAttempt[\s\S]*?rememberConfirmedBuild\(currentBuild\)/,
  "Una recarga con la URL anti-caché debe dejar registrada la versión realmente cargada."
);

assert.match(
  appUpdateSource,
  /function refreshCanonicalDocumentCache\([\s\S]*?cache:\s*"reload"[\s\S]*?Cache-Control[\s\S]*?no-cache/,
  "Después de actualizar con URL anti-caché debe revalidarse también la URL raíz para no dejar almacenado el HTML anterior en el móvil."
);

assert.match(
  appUpdateSource,
  /if \(forcedReloadAttempt\)\s*\{\s*rememberConfirmedBuild\(currentBuild\);\s*refreshCanonicalDocumentCache\(\);/,
  "La actualización del caché de la URL raíz debe ejecutarse después de una recarga de actualización, no en cada visita."
);

const scriptSources = [...html.matchAll(/<script\s+src="([^"]+)"/g)]
  .map(match => match[1].split("?")[0]);

const loadedSourceFiles = new Set(
  scriptSources.filter(
    source => source.startsWith("src/") && source.endsWith(".js")
  )
);

const intentionallyUnloadedSourceFiles = new Set([
  "rehearsals-data.js"
]);

for (const file of jsFiles) {
  const relativeSource = "src/" + file.slice(srcDir.length + 1).replaceAll("\\", "/");

  if (intentionallyUnloadedSourceFiles.has(relativeSource.slice(4))) {
    continue;
  }

  assert.ok(
    loadedSourceFiles.has(relativeSource),
    relativeSource + " existe en src/ pero no está cargado por index.html."
  );
}

for (const source of scriptSources) {
  if (!source.startsWith("src/")) {
    continue;
  }

  const file = join(root, source);

  assert.ok(
    statSync(file).isFile(),
    "El script referenciado por index.html no existe: " + source
  );
}

[
  "src/app-dom.js",
  "src/app-shell.js",
  "src/app-band.js",
  "src/songs-color.js",
  "src/app-auth.js",
  "src/app-update-state.js",
  "src/app-update.js",
  "src/metronome.js",
  "src/app-navigation.js",
  "src/styles.css",
  "src/rich-text-composer.js",
  "src/comments-general.js",
  "src/proposals-content.js",
  "src/proposals-form-ui.js",
  "src/songs-comparison.js",
  "src/songs-detail.js",
  "src/materials-editor.js"
].forEach(source => {
  if (source.endsWith(".js")) {
    assertScriptLoadedOnce(scriptSources, source);
  }
});

assertScriptBefore(
  html,
  "src/lists-view.js",
  "src/lists-form.js"
);

assertScriptBefore(
  html,
  "src/app-shell.js",
  "src/app-band.js"
);

assertScriptBefore(
  html,
  "src/songs-filters.js",
  "src/songs-color.js"
);

assertScriptBefore(
  html,
  "src/songs-color.js",
  "src/songs-controller.js"
);

assertScriptBefore(
  html,
  "src/songs-color.js",
  "src/songs-detail.js"
);

const appShellSource = readFileSync(
  join(srcDir, "app-shell.js"),
  "utf8"
);
const songsColorSource = readFileSync(
  join(srcDir, "songs-color.js"),
  "utf8"
);
assert.match(
  songsColorSource,
  /color-picker-toggle/,
  "El selector debe mostrar un único indicador compacto."
);
assert.match(
  songsColorSource,
  /container\.classList\.toggle/,
  "El indicador debe abrir y cerrar la paleta."
);
assert.match(
  songsColorSource,
  /color-palette/,
  "La gama completa debe estar dentro de una paleta desplegable."
);

assert.doesNotMatch(
  appShellSource,
  /function\s+renderColorPicker\s*\(/,
  "app-shell.js no debe contener el selector de color de Canciones."
);
assert.match(
  songsColorSource,
  /function\s+renderColorPicker\s*\(/,
  "songs-color.js debe contener el selector de color de Canciones."
);

assertScriptBefore(
  html,
  "src/app-navigation.js",
  "src/app-auth.js"
);

assertScriptBefore(
  html,
  "src/materials-formatting.js",
  "src/materials-view.js"
);

assertScriptBefore(
  html,
  "src/materials-formatting.js",
  "src/materials-editor.js"
);

assert.match(
  html,
  /id="materialBoldBtn"/,
  "El editor de Materiales debe incluir el botón de negrita."
);

assert.match(
  html,
  /id="materialItalicBtn"/,
  "El editor de Materiales debe incluir el botón de cursiva junto a negrita."
);

assert.match(
  html,
  /id="materialParenthesesBtn"/,
  "El editor de Materiales debe incluir el botón de paréntesis."
);

assert.match(
  html,
  /id="materialBracketsBtn"/,
  "El editor de Materiales debe incluir el botón de corchetes."
);

assert.match(
  html,
  /id="materialSize1Btn"/,
  "El editor de Materiales debe incluir el primer tamaño de texto."
);

assert.match(
  html,
  /id="materialSize2Btn"/,
  "El editor de Materiales debe incluir el segundo tamaño de texto."
);

for (const buttonId of [
  "materialBoldBtn",
  "materialItalicBtn",
  "materialSize1Btn",
  "materialSize2Btn"
]) {
  const buttonStart = html.indexOf('id="' + buttonId + '"');
  const buttonEnd = html.indexOf(">", buttonStart);
  assert.ok(buttonStart >= 0 && buttonEnd > buttonStart);
  assert.match(
    html.slice(buttonStart, buttonEnd),
    /aria-pressed="false"/,
    buttonId + " debe exponer su estado activo a tecnologías de asistencia."
  );
}

const materialEditorStateSource = readFileSync(
  join(srcDir, "materials-editor.js"),
  "utf8"
);

assert.match(
  materialEditorStateSource,
  /function updateMaterialFormattingButtonStates\s*\(/,
  "El estado de los botones debe actualizarse según el formato de la selección."
);

assert.match(
  materialEditorStateSource,
  /isCommandActive\("bold"\)/,
  "Negrita debe reflejarse como activa cuando corresponda."
);

assert.match(
  materialEditorStateSource,
  /isCommandActive\("italic"\)/,
  "Cursiva debe reflejarse como activa cuando corresponda."
);

assert.match(
  materialEditorStateSource,
  /classList\.add\(\s*"is-action-feedback"/,
  "Los botones de inserción de símbolos deben ofrecer feedback visual tras usarlos."
);

assert.match(
  styles,
  /\.material-format-btn\.is-active[\s\S]*?\.material-format-btn\.is-action-feedback/,
  "Los estados activos y el feedback de inserción deben distinguirse visualmente."
);

const materialFormattingSource = readFileSync(
  join(srcDir, "materials-formatting.js"),
  "utf8"
);

assert.match(
  materialFormattingSource,
  /BANDABASE_RICH_TEXT_V1:/,
  "El formato enriquecido de Materiales debe tener un formato persistente identificable."
);
assert.match(
  materialFormattingSource,
  /material-text-size-1/,
  "Debe existir el primer tamaño enriquecido."
);
assert.match(
  materialFormattingSource,
  /material-text-size-2/,
  "Debe existir el segundo tamaño enriquecido."
);
assert.match(
  materialFormattingSource,
  /material-text-size-normal/,
  "Debe existir un formato de tamaño normal que permita deshacer A+ o A++ dentro de otro tamaño sin perder el tamaño base."
);
assert.doesNotMatch(
  materialFormattingSource,
  /blockquote[^>]*material-indent/,
  "La sangría debe guardarse como espacios, no como un bloque que desplace el texto demasiado."
);

const {
  parseMaterialAudioMarkerTime,
  formatMaterialAudioMarkerLabel,
  getMaterialAudioMarkerSecondsFromPlaybackTime
} = loadPureFunctions(
  "src/materials-formatting.js",
  [
    "parseMaterialAudioMarkerTime",
    "formatMaterialAudioMarkerLabel",
    "getMaterialAudioMarkerSecondsFromPlaybackTime"
  ]
);
assert.equal(parseMaterialAudioMarkerTime("0:30"), 30);
assert.equal(parseMaterialAudioMarkerTime("1:02"), 62);
assert.equal(parseMaterialAudioMarkerTime("1:02:03"), 3723);
assert.equal(parseMaterialAudioMarkerTime("30"), 30);
assert.equal(parseMaterialAudioMarkerTime("0:60"), null);
assert.equal(parseMaterialAudioMarkerTime("1:60:00"), null);
assert.equal(parseMaterialAudioMarkerTime("no es un tiempo"), null);
assert.equal(parseMaterialAudioMarkerTime("86401"), null);
assert.equal(formatMaterialAudioMarkerLabel(30), "0:30");
assert.equal(formatMaterialAudioMarkerLabel(62), "1:02");
assert.equal(formatMaterialAudioMarkerLabel(3723), "1:02:03");
assert.equal(getMaterialAudioMarkerSecondsFromPlaybackTime(30.9), 30);
assert.equal(getMaterialAudioMarkerSecondsFromPlaybackTime(3723.99), 3723);
assert.equal(getMaterialAudioMarkerSecondsFromPlaybackTime(0.5), 0);
assert.equal(getMaterialAudioMarkerSecondsFromPlaybackTime(-0.1), null);
assert.equal(getMaterialAudioMarkerSecondsFromPlaybackTime(86400.1), null);
assert.equal(getMaterialAudioMarkerSecondsFromPlaybackTime(Number.NaN), null);

const {
  getMaterialShortcutAction,
  getMaterialKeyboardShortcutButtonId,
  combineMaterialNotationPairs
} = loadPureFunctions(
  "src/materials-formatting.js",
  [
    "getMaterialShortcutAction",
    "getMaterialKeyboardShortcutButtonId",
    "combineMaterialNotationPairs"
  ]
);

const shortcutEvent = code => ({
  altKey: true,
  shiftKey: false,
  ctrlKey: false,
  metaKey: false,
  code
});
const expectedMaterialShortcuts = [
  ["Digit1", "bold"],
  ["Digit2", "italic"],
  ["Digit3", "parentheses"],
  ["Digit4", "brackets"],
  ["Digit5", "size1"],
  ["Digit6", "size2"],
  ["Digit0", "clearFormatting"],
  ["KeyQ", "noteSixteenth"],
  ["KeyW", "noteEighth"],
  ["KeyE", "noteQuarter"],
  ["KeyR", "noteHalf"],
  ["KeyT", "noteWhole"],
  ["KeyA", "restSixteenth"],
  ["KeyS", "restEighth"],
  ["KeyD", "restQuarter"],
  ["KeyF", "restHalf"],
  ["KeyG", "restWhole"],
  ["KeyZ", "notationDot"],
  ["KeyX", "audioMarker"],
  ["KeyC", "indentMore"],
  ["KeyV", "indentLess"]
];
for (const [code, action] of expectedMaterialShortcuts) {
  assert.equal(
    getMaterialShortcutAction(shortcutEvent(code)),
    action,
    "Alt+" + code + " debe activar la función " + action + "."
  );
}
assert.equal(getMaterialShortcutAction(shortcutEvent("Numpad1")), "bold");
assert.equal(getMaterialShortcutAction(shortcutEvent("Numpad6")), "size2");
assert.equal(getMaterialShortcutAction(shortcutEvent("Numpad0")), "clearFormatting");
for (const [action, buttonId] of [
  ["bold", "materialBoldBtn"],
  ["italic", "materialItalicBtn"],
  ["parentheses", "materialParenthesesBtn"],
  ["brackets", "materialBracketsBtn"],
  ["size1", "materialSize1Btn"],
  ["size2", "materialSize2Btn"],
  ["noteSixteenth", "materialNoteSixteenthBtn"],
  ["restWhole", "materialRestWholeBtn"]
]) {
  assert.equal(
    getMaterialKeyboardShortcutButtonId(action),
    buttonId,
    action + " debe estar conectado a su botón real."
  );
}
assert.equal(getMaterialKeyboardShortcutButtonId("not-an-action"), null);
assert.equal(getMaterialShortcutAction(shortcutEvent("Digit7")), null);
assert.equal(getMaterialShortcutAction(shortcutEvent("Digit8")), null);
assert.equal(getMaterialShortcutAction(shortcutEvent("Digit9")), null);
assert.equal(
  getMaterialShortcutAction({ ...shortcutEvent("Digit1"), altKey: false }),
  null,
  "Los números normales no deben activar atajos de formato."
);
assert.equal(
  getMaterialShortcutAction({ ...shortcutEvent("Digit1"), ctrlKey: true }),
  null,
  "No debe secuestrarse una combinación con Ctrl."
);
assert.equal(
  getMaterialShortcutAction({ ...shortcutEvent("KeyQ"), shiftKey: true }),
  null,
  "No debe secuestrarse una combinación con Shift."
);

assert.equal(
  combineMaterialNotationPairs("𝅘𝅥𝅮  𝅘𝅥𝅮"),
  "♫",
  "Dos corcheas consecutivas deben unirse visualmente como pareja con beam."
);
assert.equal(
  combineMaterialNotationPairs("𝅘𝅥𝅯 𝅘𝅥𝅯"),
  "♬",
  "Dos semicorcheas consecutivas deben unirse visualmente como pareja con doble beam."
);
assert.equal(
  combineMaterialNotationPairs("𝅘𝅥𝅮  𝅘𝅥𝅮  𝅘𝅥𝅮  𝅘𝅥𝅮"),
  "♫♫",
  "Cuatro corcheas consecutivas deben quedar agrupadas en dos parejas contiguas."
);
assert.equal(
  combineMaterialNotationPairs("𝅘𝅥  𝅘𝅥"),
  "𝅘𝅥  𝅘𝅥",
  "Las negras consecutivas no deben unirse con un beam."
);
assert.equal(
  combineMaterialNotationPairs("𝅘𝅥𝅮𝅭  𝅘𝅥𝅮𝅭"),
  "𝅘𝅥𝅮𝅭  𝅘𝅥𝅮𝅭",
  "Las corcheas con puntillo no deben perder sus puntillos al agruparse."
);

const {
  getAudioGainMultiplier
} = loadPureFunctions(
  "src/utils.js",
  ["getAudioGainMultiplier"]
);

assert.equal(getAudioGainMultiplier(50), 0.5);
assert.equal(getAudioGainMultiplier(100), 1);
assert.equal(getAudioGainMultiplier(150), 1.5);
assert.equal(getAudioGainMultiplier(200), 2);
assert.equal(
  getAudioGainMultiplier(300),
  2,
  "El amplificador adicional debe tener un techo de 2x."
);
assert.equal(getAudioGainMultiplier("no válido"), 1.5);

const {
  calculateMaterialForcedCaretPadding
} = loadPureFunctions(
  "src/materials-formatting.js",
  ["calculateMaterialForcedCaretPadding"]
);

const sameLineCaretPadding =
  calculateMaterialForcedCaretPadding(
    40, 30, 110, 30, 22, 6, 10
  );

assert.equal(sameLineCaretPadding.lineBreaks, 0);
assert.equal(
  sameLineCaretPadding.spaces,
  12,
  "El doble clic después del texto debe insertar espacios hasta aproximar el punto elegido."
);

const lowerBlankLinePadding =
  calculateMaterialForcedCaretPadding(
    40, 30, 58, 74, 22, 6, 10
  );

assert.equal(
  lowerBlankLinePadding.lineBreaks,
  2,
  "El doble clic varias líneas debajo debe crear las líneas vacías necesarias."
);
assert.equal(
  lowerBlankLinePadding.spaces,
  8,
  "Después de crear líneas vacías, la posición horizontal debe medirse desde el inicio del texto."
);

const caretAboveClickPadding =
  calculateMaterialForcedCaretPadding(
    40, 74, 58, 30, 22, 6, 10
  );

assert.equal(
  caretAboveClickPadding.lineBreaks,
  0,
  "Una diferencia vertical negativa no debe eliminar texto ni insertar saltos."
);

const {
  getNextMaterialTextSizeClass
} = loadPureFunctions(
  "src/materials-formatting.js",
  ["getNextMaterialTextSizeClass"]
);

assert.equal(
  getNextMaterialTextSizeClass(null, "material-text-size-1"),
  "material-text-size-1"
);
assert.equal(
  getNextMaterialTextSizeClass("material-text-size-1", "material-text-size-1"),
  "material-text-size-normal",
  "Pulsar el mismo tamaño debe volver al tamaño normal en lugar de crear otro envoltorio."
);
assert.equal(
  getNextMaterialTextSizeClass("material-text-size-normal", "material-text-size-1"),
  "material-text-size-1"
);
assert.equal(
  getNextMaterialTextSizeClass("material-text-size-1", "material-text-size-2"),
  "material-text-size-2",
  "Cambiar de A+ a A++ debe reemplazar el tamaño existente."
);

const listsDataSource = readFileSync(
  join(srcDir, "lists-data.js"),
  "utf8"
);
assert.match(
  listsDataSource,
  /rpc\(\s*"save_band_list_with_managers"/,
  "Guardar la lista y sus responsables debe usar una operación atómica del backend."
);
assert.match(
  listsDataSource,
  /rpc\(\s*"replace_song_list_assignments"/,
  "Cambiar una canción entre varias listas debe usar una operación atómica del backend."
);
const listsViewSource = readFileSync(
  join(srcDir, "lists-view.js"),
  "utf8"
);
assert.match(
  listsViewSource,
  /saveBandListWithManagers\(/,
  "El guardado de listas debe delegar lista y responsables a la misma operación."
);
assert.doesNotMatch(
  listsViewSource,
  /replaceBandListManagers\(/,
  "El guardado de lista no debe borrar responsables con una escritura separada."
);
const songsSingersSource = readFileSync(
  join(srcDir, "songs-singers.js"),
  "utf8"
);
assert.match(
  songsSingersSource,
  /rpc\(\s*"save_song_with_singers"/,
  "Los datos de canción y cantantes deben guardar en una misma transacción."
);
const songsDetailSource = readFileSync(
  join(srcDir, "songs-detail.js"),
  "utf8"
);
assert.match(
  songsDetailSource,
  /saveSongWithSingers\(/,
  "El formulario de canción debe usar el guardado atómico de campos y cantantes."
);
assert.doesNotMatch(
  songsDetailSource,
  /await updateSong\([\s\S]*?await replaceSongSingers\(/,
  "No se deben guardar campos y cantantes en dos solicitudes separadas."
);
const commentsDataSource = readFileSync(
  join(srcDir, "comments-data.js"),
  "utf8"
);
assert.match(
  commentsDataSource,
  /rpc\(\s*"trash_comments_bulk"/,
  "La papelera de comentarios múltiples debe ser una operación atómica."
);
assert.doesNotMatch(
  commentsDataSource.slice(commentsDataSource.indexOf("async function deleteComments")),
  /for\s*\(const commentId of ids\)/,
  "Eliminar múltiples comentarios no debe seguir enviando una solicitud por fila."
);
const songsControllerSource = readFileSync(
  join(srcDir, "songs-controller.js"),
  "utf8"
);
assert.match(
  songsControllerSource,
  /replaceSongListAssignments\(/,
  "Las asignaciones de una canción a varias listas deben guardarse en una operación."
);

assert.match(
  materialFormattingSource,
  /<a\b/,
  "El formato enriquecido de Materiales debe conservar enlaces."
);

assert.match(
  materialFormattingSource,
  /createMaterialAutoLinkFragment/,
  "El editor de Materiales debe poder convertir URLs en enlaces."
);

assert.match(
  materialFormattingSource,
  /node\.tagName === "I"\s*\|\|\s*node\.tagName === "EM"/,
  "El formato enriquecido debe reconocer cursiva al guardar, restaurar y mostrar."
);

assert.ok(
  materialFormattingSource.includes("function materialRichTextHasMarkup") &&
  materialFormattingSource.includes("material-text-size-"),
  "La detección del formato enriquecido debe reconocer cursiva y tamaños de texto sin depender de bloques de sangría."
);

assert.ok(
  materialFormattingSource.includes('"<em>" +') &&
  materialFormattingSource.includes('"</em>"'),
  "La cursiva debe guardarse como marcado enriquecido seguro."
);

const materialEditorFormattingSource = readFileSync(
  join(srcDir, "materials-editor.js"),
  "utf8"
);

assert.match(
  materialEditorFormattingSource,
  /function restoreMaterialSelection\(\s*rangeToRestore = materialSelectionRange/,
  "La restauración debe aceptar una copia de la selección, sin depender de un estado que el evento focus pueda sobrescribir."
);

assert.match(
  materialEditorFormattingSource,
  /addEventListener\(\s*"dblclick",\s*placeMaterialCaretAtDoubleClick/,
  "La posición especial debe activarse con doble clic, sin alterar el clic simple."
);

assert.match(
  materialEditorFormattingSource,
  /caretPositionFromPoint[\s\S]*?caretRangeFromPoint/,
  "El doble clic debe consultar la posición real del cursor con las API de coordenadas del navegador."
);

assert.match(
  materialEditorFormattingSource,
  /hasMaterialTextAtOrAfterPointOnLine\([\s\S]*?padding\.spaces/,
  "Al hacer doble clic sobre texto existente, el editor no debe insertar espacios por el mero hecho de que la posición de cursor quede dentro de un carácter."
);

assert.match(
  materialEditorFormattingSource,
  /"\\n"\.repeat\(\s*padding\.lineBreaks\s*\)/,
  "El doble clic en una zona vacía inferior debe crear saltos de línea hasta el renglón solicitado."
);

assert.match(
  materialEditorFormattingSource,
  /function moveMaterialCaretAboveBlankLine\([\s\S]*?range\.setStart\([\s\S]*?value\[index\] === "\\n"/,
  "Si el navegador ubica el cursor en el renglón inferior, el doble clic debe poder volver al salto que precede la línea vacía."
);

assert.match(
  materialEditorFormattingSource,
  /const linesAbove[\s\S]*?moveMaterialCaretAboveBlankLine\([\s\S]*?getMaterialRangeCaretPoint/,
  "El editor debe corregir el renglón devuelto por el navegador antes de calcular los espacios de posicionamiento."
);

assert.match(
  materialEditorFormattingSource,
  /function focusMaterialEditorForFormatting\(\)[\s\S]*?const savedRange =\s*materialSelectionRange\?\.cloneRange\(\) \|\| null;[\s\S]*?editor\.focus\(\);[\s\S]*?restoreMaterialSelection\(savedRange\)/,
  "El formato debe conservar la selección original antes de devolver el foco al editor."
);

assert.match(
  materialEditorFormattingSource,
  /fragment\.appendChild\(\s*closing\s*\);[\s\S]*?range\.insertNode\(\s*fragment\s*\);[\s\S]*?range\.setStartAfter\(\s*closing\s*\)/,
  "Tras encerrar una selección, el cursor debe quedar después del cierre para que el siguiente formato no se aplique al rango equivocado."
);

assert.match(
  materialEditorFormattingSource,
  /executeMaterialTextCommand\([\s\S]{0,80}"italic"/,
  "El botón de cursiva debe ejecutar la orden de formato italic."
);

assert.match(
  materialEditorFormattingSource,
  /function getMaterialTextSizeElementForRange\([\s\S]*?exactContentsOnly = false[\s\S]*?selectedText === element\.textContent/,
  "El editor debe reconocer el tamaño propio ya aplicado al texto seleccionado después de guardar y volver a abrir."
);

assert.match(
  materialEditorFormattingSource,
  /function toggleMaterialTextSize\([\s\S]*?const exactSizeElement[\s\S]*?clearMaterialTextSizeDescendants\([\s\S]*?wrapper\.className =\s*nextClass/,
  "Al volver a aplicar un tamaño sobre la misma selección, debe reutilizar el envoltorio existente."
);

assert.match(
  materialEditorFormattingSource,
  /range\.extractContents\(\)[\s\S]*?clearMaterialTextSizeDescendants\([\s\S]*?wrapper\.className =\s*nextClass/,
  "Al cambiar el tamaño de una selección parcial, debe eliminar los tamaños heredados del fragmento antes de envolverlo."
);

assert.match(
  styles,
  /\.material-text-size-normal[\s\S]*?font-size:\s*1rem/,
  "El tamaño normal debe restablecer una medida base, incluso dentro de una selección previamente ampliada."
);

assert.match(
  styles,
  /\.material-text-size-1[\s\S]*?font-size:\s*1\.25rem[\s\S]*?\.material-text-size-2[\s\S]*?font-size:\s*1\.5rem/,
  "A+ y A++ deben usar medidas basadas en la raíz para que los tamaños anidados no se multipliquen."
);

assert.doesNotMatch(
  styles,
  /font-size:\s*1\.25em|font-size:\s*1\.5em/,
  "Los tamaños de Materiales no deben escalar multiplicándose con el tamaño heredado."
);

const appNavigationSource = readFileSync(
  join(srcDir, "app-navigation.js"),
  "utf8"
);

assert.doesNotMatch(
  appNavigationSource,
  /handleAuthSession\(/,
  "app-navigation.js no debe iniciar directamente el flujo de autenticación."
);


assertScriptBefore(
  html,
  "src/app-band.js",
  "src/app-auth.js"
);

const appAuthSource = readFileSync(
  join(srcDir, "app-auth.js"),
  "utf8"
);

assert.match(
  appAuthSource,
  /setTimeout\(\(\) => \{[\s\S]*void handleAuthSession\(session\);[\s\S]*\}, 0\);/,
  "El callback de autenticación debe diferir handleAuthSession para no hacer llamadas Supabase dentro del callback."
);

assert.match(
  appAuthSource,
  /data\?\.session[\s\S]*await handleAuthSession\(data\.session\)/,
  "El login debe usar directamente la sesión devuelta por signInWithPassword para iniciar la aplicación."
);

assert.match(
  appAuthSource,
  /event === "INITIAL_SESSION"[\s\S]*return;/,
  "El evento INITIAL_SESSION no debe competir con la recuperación explícita de sesión."
);

assert.match(
  appAuthSource,
  /supabaseClient\.auth\.getSession\(\)/,
  "La autenticación debe recuperar explícitamente la sesión persistida al iniciar la aplicación."
);

assert.doesNotMatch(
  appAuthSource,
  /onAuthStateChange\([\s\S]*function\(event, session\) \{\s*void handleAuthSession\(session\);/,
  "El callback de autenticación no debe invocar handleAuthSession directamente."
);

// The create-song form must remain closed after restoring the persisted auth session.
assert.match(
  appAuthSource,
  /getElementById\("createSongCard"\)\?\.classList\.add\("hidden"\)/,
  "El reinicio de autenticación debe mantener cerrado el formulario de nueva canción."
);
assert.doesNotMatch(
  appAuthSource,
  /getElementById\("createSongCard"\)\?\.classList\.remove\("hidden"\)/,
  "El reinicio de autenticación no debe volver a mostrar el formulario de nueva canción."
);
assert.match(
  appNavigationSource,
  /if\s*\(\s*sectionName === "canciones"\s*&&\s*!currentSong\s*\)[\s\S]*?getElementById\(\s*"createSongCard"\s*\)\?\.classList\.add\(\s*"hidden"\s*\)/,
  "Al entrar a Canciones sin editar una canción, debe quedar visible el catálogo y oculto el formulario de alta."
);

const appBandSource = readFileSync(
  join(srcDir, "app-band.js"),
  "utf8"
);

assert.doesNotMatch(
  appShellSource,
  /function\s+loadCurrentBand\s*\(/,
  "app-shell.js no debe contener la gestión de la Banda actual."
);
assert.match(
  appBandSource,
  /function\s+loadCurrentBand\s*\(/,
  "app-band.js debe contener la gestión de la Banda actual."
);

assertScriptBefore(
  html,
  "src/rich-text-composer.js",
  "src/comments-view.js"
);

assertScriptBefore(
  html,
  "src/comments-view.js",
  "src/comments-save.js"
);

assertScriptBefore(
  html,
  "src/comments-save.js",
  "src/comments-general.js"
);

assertScriptBefore(
  html,
  "src/comments-view.js",
  "src/comments-general.js"
);

assertScriptBefore(
  html,
  "src/proposals-content.js",
  "src/proposals-view.js"
);

assertScriptBefore(
  html,
  "src/proposals-view.js",
  "src/proposals-form-ui.js"
);

assertScriptBefore(
  html,
  "src/materials-view.js",
  "src/materials-editor.js"
);

assertScriptBefore(
  html,
  "src/materials-editor.js",
  "src/materials-save.js"
);


assertScriptBefore(
  html,
  "src/materials-editor.js",
  "src/songs-comparison.js"
);

assertScriptBefore(
  html,
  "src/songs-comparison.js",
  "src/songs-controller.js"
);

assertScriptBefore(
  html,
  "src/songs-controller.js",
  "src/songs-detail.js"
);

assertScriptBefore(
  html,
  "src/songs-detail.js",
  "src/app-navigation.js"
);

const noticePosition = html.indexOf('<div id="notice"></div>');
const appDomPosition = html.indexOf(scriptTagFor("src/app-dom.js"));

assert.ok(
  noticePosition >= 0 &&
  appDomPosition > noticePosition,
  "app-dom.js debe cargarse después de que exista el DOM de la aplicación."
);

assertScriptBefore(
  html,
  "src/app-dom.js",
  "src/rich-text-composer.js"
);

assert.equal(
  (html.match(/<link\s+[^>]*href="src\/styles\.css(?:\?[^"]*)?"[^>]*>/gi) || []).length,
  1,
  "styles.css debe cargarse exactamente una vez."
);

assert.equal(
  (html.match(/<style(?:\s+[^>]*)?>[\s\S]*?<\/style>/gi) || []).length,
  0,
  "index.html no debe contener bloques style inline."
);

assert.equal(
  (html.match(/<script>\s*[\s\S]*?<\/script>/g) || []).length,
  0,
  "index.html no debe contener scripts JavaScript inline."
);

assert.doesNotMatch(
  html,
  /<script>\s*<script\s+src=/i,
  "No debe haber etiquetas <script> anidadas."
);

console.log(
  "OK: " + jsFiles.length + " archivos JavaScript pasan la comprobación de sintaxis."
);
console.log(
  "OK: todas las referencias src/* de index.html apuntan a archivos existentes."
);

function loadPureFunctions(sourcePath, functionNames) {
  const source = readFileSync(
    join(root, sourcePath),
    "utf8"
  );

  const exportsExpression = functionNames
    .map(name => name + ": " + name)
    .join(", ");

  const context = { URL };
  vm.runInNewContext(
    source +
      "\n" +
      "globalThis.__testExports = { " +
      exportsExpression +
      " };",
    context,
    { filename: sourcePath }
  );

  return context.__testExports;
}

const {
  parseDuration,
  formatDuration,
  normalizeText,
  uniqueSorted,
  normalizeBandInstruments,
  formatBandInstruments
} = loadPureFunctions(
  "src/utils.js",
  [
    "parseDuration",
    "formatDuration",
    "normalizeText",
    "uniqueSorted",
    "normalizeBandInstruments",
    "formatBandInstruments"
  ]
);

const {
  STORAGE_UPLOAD_MAX_BYTES,
  getStorageUploadSizeError
} = loadPureFunctions(
  "src/utils.js",
  ["STORAGE_UPLOAD_MAX_BYTES", "getStorageUploadSizeError"]
);
assert.equal(STORAGE_UPLOAD_MAX_BYTES, 50 * 1024 * 1024);
assert.equal(
  getStorageUploadSizeError({ name: "audio.wav", size: STORAGE_UPLOAD_MAX_BYTES }),
  null,
  "Un archivo dentro del límite permitido debe poder seleccionarse."
);
assert.match(
  getStorageUploadSizeError({ name: "audio-grande.wav", size: STORAGE_UPLOAD_MAX_BYTES + 1 }),
  /audio-grande\.wav.*50 MiB/,
  "Un archivo mayor al límite debe rechazarse con un mensaje claro."
);
assert.equal(getStorageUploadSizeError(null), null);

assert.equal(parseDuration("3:05"), 185);
assert.equal(parseDuration(" 90 "), 90);
assert.equal(parseDuration("2:70"), 190);
assert.equal(parseDuration(""), null);
assert.equal(parseDuration("abc"), null);

assert.equal(formatDuration(185), "3:05");
assert.equal(formatDuration(90), "1:30");
assert.equal(formatDuration(null), "—");
assert.equal(formatDuration("abc"), "—");

assert.equal(normalizeText("  Canto "), "canto");
assert.deepEqual(
  Array.from(uniqueSorted(["Guitarra", "voz", " guitarra ", "Voz", "Bajo"])),
  ["Bajo", "guitarra", "Voz"]
);

assert.deepEqual(
  Array.from(normalizeBandInstruments([
    "guitar",
    "voice",
    "guitar",
    "invalid",
    "voice"
  ])),
  ["guitar", "voice"]
);

assert.equal(
  formatBandInstruments(["guitar", "voice", "invalid"]),
  "Guitarra, Voz",
  "El helper de texto debe devolver etiquetas sin depender de glifos emoji; los SVG se renderizan por separado."
);

const {
  parseMetronomeMeter,
  getMetronomeBarQuarterNotes,
  getMetronomeGroupStartPositions,
  getMetronomeSubdivisionQuarterNotes,
  getMetronomeClickIntervalSeconds,
  getMetronomeManualSyncAudioZeroTime,
  getMetronomeNextSyncQuarterPosition,
  getMetronomeBarQuarterPosition,
  getMetronomeSyncClickContextTime
} = loadPureFunctions(
  "src/metronome.js",
  [
    "parseMetronomeMeter",
    "getMetronomeBarQuarterNotes",
    "getMetronomeGroupStartPositions",
    "getMetronomeSubdivisionQuarterNotes",
    "getMetronomeClickIntervalSeconds",
    "getMetronomeManualSyncAudioZeroTime",
    "getMetronomeNextSyncQuarterPosition",
    "getMetronomeBarQuarterPosition",
    "getMetronomeSyncClickContextTime"
  ]
);

const parsedMetronomeMeter =
  parseMetronomeMeter("6/8");

assert.equal(
  parsedMetronomeMeter?.numerator,
  6
);

assert.equal(
  parsedMetronomeMeter?.denominator,
  8
);

assert.equal(
  parseMetronomeMeter("11/8"),
  null
);

assert.equal(
  getMetronomeBarQuarterNotes("4/4"),
  4
);

assert.equal(
  getMetronomeBarQuarterNotes("6/8"),
  3
);

assert.deepEqual(
  Array.from(
    getMetronomeGroupStartPositions("6/8")
  ),
  [0, 1.5]
);

assert.deepEqual(
  Array.from(
    getMetronomeGroupStartPositions("7/8")
  ),
  [0, 1, 2]
);

assert.equal(
  getMetronomeSubdivisionQuarterNotes("quarter"),
  1
);

assert.equal(
  getMetronomeSubdivisionQuarterNotes("white"),
  2
);

assert.equal(
  getMetronomeSubdivisionQuarterNotes("eighth"),
  0.5
);

assert.equal(
  getMetronomeClickIntervalSeconds(120, "quarter"),
  0.5
);

assert.equal(
  getMetronomeClickIntervalSeconds(120, "white"),
  1
);

assert.equal(
  getMetronomeClickIntervalSeconds(120, "eighth"),
  0.25
);
assert.ok(
  Math.abs(getMetronomeClickIntervalSeconds(123.45, "quarter") - 60 / 123.45) < 1e-12,
  "El metrónomo debe calcular intervalos con BPM fraccionarios sin redondearlos."
);

assert.equal(getMetronomeManualSyncAudioZeroTime(20, 5), 15);
assert.equal(getMetronomeManualSyncAudioZeroTime(3.5, 0.25), 3.25);
assert.equal(getMetronomeManualSyncAudioZeroTime(20, 5, 1.25), 13.75);
assert.equal(getMetronomeManualSyncAudioZeroTime(20, 5, 0.5), 17.5);
assert.equal(getMetronomeManualSyncAudioZeroTime(-1, 0.5), null);
assert.equal(getMetronomeManualSyncAudioZeroTime(10, Number.NaN), null);
assert.equal(getMetronomeManualSyncAudioZeroTime(10, 1, 0), null);
assert.equal(getMetronomeNextSyncQuarterPosition(0, 120, "quarter"), 0);
assert.equal(getMetronomeNextSyncQuarterPosition(0.26, 120, "quarter"), 1);
assert.equal(getMetronomeNextSyncQuarterPosition(0.5, 120, "quarter"), 1);
assert.equal(getMetronomeNextSyncQuarterPosition(0.26, 120, "eighth"), 1);
assert.equal(getMetronomeNextSyncQuarterPosition(10.1, 120, "quarter", 10), 1);
assert.equal(getMetronomeNextSyncQuarterPosition(0.1, 120, "quarter", 1), -1);
assert.equal(getMetronomeNextSyncQuarterPosition(-1, 120, "quarter"), null);
assert.equal(getMetronomeBarQuarterPosition(4.5, 3), 1.5);
assert.equal(getMetronomeBarQuarterPosition(6, 3), 0);
assert.equal(getMetronomeBarQuarterPosition(3, 0), null);
assert.equal(getMetronomeSyncClickContextTime(2, 5, 120, 1, 10), 10.5);
assert.equal(getMetronomeSyncClickContextTime(2, 5, 120, 2, 10), 10.25);
assert.equal(getMetronomeSyncClickContextTime(2.499, 5, 120, 1, 10), 10.01);
assert.equal(getMetronomeSyncClickContextTime(2, 5, 120, 1, 10, 2), 12.5);
assert.equal(getMetronomeSyncClickContextTime(0.1, -1, 120, 1, 10, 1), 10.4);
assert.equal(getMetronomeSyncClickContextTime(-1, 5, 120, 1, 10), null);

const metronomeSource = readFileSync(
  join(srcDir, "metronome.js"),
  "utf8"
);
assert.match(
  metronomeSource,
  /METRONOME_INITIAL_CLICK_LEAD_SECONDS\s*=\s*0\.01/,
  "El primer clic debe programarse con una anticipación inicial mínima, no 50 ms."
);
assert.match(
  metronomeSource,
  /METRONOME_SCHEDULE_AHEAD_SECONDS\s*=\s*0\.12/,
  "El planificador debe conservar su anticipación para mantener la regularidad."
);
assert.match(
  metronomeSource,
  /function scheduleMetronomeAhead\([\s\S]*?if \(metronomeSyncEnabled\)[\s\S]*?player\.currentTime[\s\S]*?getMetronomeSyncClickContextTime[\s\S]*?playbackRate/,
  "El metrónomo sincronizado debe calcular cada clic usando la posición y velocidad del audio."
);
assert.match(
  metronomeSource,
  /function handleMetronomeSyncAudioEvent\([\s\S]*?event\.type === "play"[\s\S]*?event\.type === "seeking"[\s\S]*?event\.type === "seeked"[\s\S]*?event\.type === "pause" \|\| event\.type === "ended"/,
  "La sincronización debe seguir reproducción, búsqueda, pausa y fin del audio."
);
assert.match(
  metronomeSource,
  /function captureManualMetronomeSyncCalibration\([\s\S]*?getPlayingMaterialAudioPlayers\(\)[\s\S]*?metronomeGridOriginContextTime[\s\S]*?saveMetronomeSyncCalibration/,
  "La calibración manual debe capturar la fase con una o varias pistas alineadas y guardar un ajuste reutilizable por canción."
);
assert.match(
  metronomeSource,
  /function readMetronomeSyncCalibration\([\s\S]*?window\.localStorage\.getItem[\s\S]*?calibration\.bpm[\s\S]*?calibration\.meter/,
  "La calibración debe compartirse por canción, migrar ajustes por pista anteriores y validarse frente a BPM/métrica."
);
assert.match(
  metronomeSource,
  /metronomeSyncAudioZeroTime\s*\+\s*targetQuarterPosition\s*\*\s*60\s*\/\s*config\.bpm/,
  "El planificador sincronizado debe calcular cada clic usando la referencia manual guardada."
);
assert.match(
  readFileSync(indexPath, "utf8"),
  /id="metronomeSyncCalibrateBtn"[\s\S]*?id="metronomeSyncCalibrationStatus"/,
  "La interfaz debe exponer el botón y el estado de calibración manual."
);
assert.match(
  metronomeSource,
  /function cancelScheduledMetronomeSounds\([\s\S]*?oscillator\.stop\(now\)/,
  "Al pausar o buscar el audio, hay que cancelar clics ya programados para evitar latigazos fuera de fase."
);
assert.match(
  readFileSync(indexPath, "utf8"),
  /id="metronomeSyncAudioInput" type="checkbox"/,
  "La interfaz debe permitir activar o desactivar la sincronización con audio."
);

const metronomeIndexSource = readFileSync(indexPath, "utf8");
for (const id of ["newSongBpm", "detailBpm", "originalBpm", "metronomeBpmInput"]) {
  assert.match(
    metronomeIndexSource,
    new RegExp('id="' + id + '"[\\s\\S]*?step="0\\.01"[\\s\\S]*?inputmode="decimal"'),
    id + " debe admitir BPM con dos decimales y mostrar teclado decimal en celular."
  );
}
assert.match(
  metronomeSource,
  /Math\.round\([\s\S]*?60000 \/ medianInterval[\s\S]*?\* 100[\s\S]*?\) \/ 100/,
  "Tap tempo debe conservar hasta dos decimales en el resultado."
);

const {
  isMaterialRichTextContent,
  materialRichTextHasMarkup,
  getMaterialAutoLinkUrl,
  serializeMaterialAutoLinkedText,
  renderMaterialRichTextTextNode,
  splitMaterialComposerNodeByAttachments
} = loadPureFunctions(
  "src/materials-formatting.js",
  [
    "isMaterialRichTextContent",
    "materialRichTextHasMarkup",
    "getMaterialAutoLinkUrl",
    "serializeMaterialAutoLinkedText",
    "renderMaterialRichTextTextNode",
    "splitMaterialComposerNodeByAttachments"
  ]
);

assert.equal(
  isMaterialRichTextContent(
    "BANDABASE_RICH_TEXT_V1:<strong>Verso</strong>"
  ),
  true
);

assert.equal(
  isMaterialRichTextContent(
    "Verso normal"
  ),
  false
);

assert.equal(
  materialRichTextHasMarkup(
    '<a href="https://www.youtube.com">YouTube</a>'
  ),
  true
);

assert.equal(
  materialRichTextHasMarkup(
    "Texto normal"
  ),
  false
);

assert.equal(
  materialRichTextHasMarkup(
    '<span class="material-text-size-1">Texto grande</span>'
  ),
  true,
  "El tamaño de texto debe persistir incluso cuando está aplicado sin negrita o cursiva."
);

assert.equal(
  materialRichTextHasMarkup(
    '<span class="material-text-size-2"><em><strong>Texto combinado</strong></em></span>'
  ),
  true,
  "La combinación de tamaño, cursiva y negrita debe conservar el formato enriquecido."
);

// Minimal DOM node doubles exercise the same splitter the editor uses.
class MockMaterialNode {
  constructor(nodeType, tagName = "", text = "", classNames = []) {
    this.nodeType = nodeType;
    this.tagName = tagName;
    this.nodeValue = nodeType === 3 ? text : null;
    this.childNodes = [];
    this.parentNode = null;
    this.classNames = new Set(classNames);
    this.classList = {
      contains: name => this.classNames.has(name)
    };
    this.dataset = {};
  }

  appendChild(node) {
    this.childNodes.push(node);
    node.parentNode = this;
    return node;
  }

  querySelector(selector) {
    if (selector !== ".material-inline-attachment") return null;

    for (const child of this.childNodes) {
      if (
        child.nodeType === 1 &&
        child.classList.contains("material-inline-attachment")
      ) {
        return child;
      }

      const nested = child.querySelector?.(selector);
      if (nested) return nested;
    }

    return null;
  }

  cloneNode(deep = false) {
    const clone = new MockMaterialNode(
      this.nodeType,
      this.tagName,
      this.nodeValue || "",
      [...this.classNames]
    );
    clone.dataset = { ...this.dataset };

    if (deep) {
      for (const child of this.childNodes) {
        clone.appendChild(child.cloneNode(true));
      }
    }

    return clone;
  }

  get textContent() {
    if (this.nodeType === 3) return this.nodeValue || "";
    return this.childNodes.map(child => child.textContent).join("");
  }
}

const formattedLine = new MockMaterialNode(
  1,
  "SPAN",
  "",
  ["material-text-size-1"]
);
const boldText = new MockMaterialNode(1, "STRONG");
boldText.appendChild(new MockMaterialNode(3, "", "Antes "));
const pendingAudio = new MockMaterialNode(
  1,
  "SPAN",
  "",
  ["material-inline-attachment"]
);
pendingAudio.dataset.pendingKey = "pending-audio";
boldText.appendChild(pendingAudio);
boldText.appendChild(new MockMaterialNode(3, "", " después"));
formattedLine.appendChild(boldText);

const splitFormattedLine =
  splitMaterialComposerNodeByAttachments(formattedLine);

assert.equal(
  splitFormattedLine.length,
  3,
  "Un archivo insertado dentro de un texto enriquecido debe partirlo en texto, adjunto y texto."
);
assert.equal(splitFormattedLine[0].node.tagName, "SPAN");
assert.equal(splitFormattedLine[0].node.classList.contains("material-text-size-1"), true);
assert.equal(splitFormattedLine[0].node.textContent, "Antes ");
assert.equal(splitFormattedLine[0].node.childNodes[0].tagName, "STRONG");
assert.equal(splitFormattedLine[1].attachment, pendingAudio);
assert.equal(splitFormattedLine[2].node.tagName, "SPAN");
assert.equal(splitFormattedLine[2].node.textContent, " después");
assert.equal(splitFormattedLine[2].node.childNodes[0].tagName, "STRONG");


assert.equal(
  serializeMaterialAutoLinkedText(
    "Mirá https://www.youtube.com/test."
  ),
  'Mirá <a href="https://www.youtube.com/test" target="_blank" rel="noopener noreferrer">https://www.youtube.com/test</a>.'
);

assert.equal(
  getMaterialAutoLinkUrl(
    "https://www.youtube.com/watch?v=abc"
  ),
  "https://www.youtube.com/watch?v=abc"
);

assert.equal(
  getMaterialAutoLinkUrl(
    "www.youtube.com/watch?v=abc"
  ),
  "https://www.youtube.com/watch?v=abc"
);

assert.equal(
  getMaterialAutoLinkUrl(
    "javascript:alert(1)"
  ),
  null
);

assert.equal(
  getMaterialAutoLinkUrl(
    "data:text/html,<script>alert(1)</script>"
  ),
  null
);
assert.equal(
  getMaterialAutoLinkUrl(
    "file:///etc/passwd"
  ),
  null
);
assert.equal(
  getMaterialAutoLinkUrl(
    "ftp://example.com/resource"
  ),
  null
);

assert.equal(
  renderMaterialRichTextTextNode(
    "Texto y https://www.youtube.com/watch?v=ejemplo."
  ),
  'Texto y <a href="https://www.youtube.com/watch?v=ejemplo" target="_blank" rel="noopener noreferrer">https://www.youtube.com/watch?v=ejemplo</a>.'
);
assert.equal(
  renderMaterialRichTextTextNode(
    "https://www.youtube.com/watch?v=ejemplo",
    true
  ),
  "https://www.youtube.com/watch?v=ejemplo",
  "El texto dentro de un enlace existente no debe generar un enlace anidado."
);
assert.equal(
  renderMaterialRichTextTextNode(
    "Texto <script>alert(1)</script>",
    true
  ),
  "Texto &lt;script&gt;alert(1)&lt;/script&gt;",
  "El texto dentro de enlaces debe seguir escapándose como HTML."
);
assert.equal(
  renderMaterialRichTextTextNode(
    "Primero\nhttps://example.com/video"
  ),
  'Primero<br><a href="https://example.com/video" target="_blank" rel="noopener noreferrer">https://example.com/video</a>'
);

const materialEditorSource = readFileSync(
  join(srcDir, "materials-editor.js"),
  "utf8"
);

assert.match(
  materialEditorSource,
  /function\s+toggleMaterialTextSize\s*\(/,
  "Los tamaños de texto de Materiales deben poder alternarse."
);
assert.match(
  materialEditorSource,
  /currentSize[\s\S]*nextSize[\s\S]*currentSize\s*===/,
  "El segundo clic debe detectar el tamaño actualmente aplicado."
);
assert.match(
  materialEditorSource,
  /function collectMaterialComposerBlocks\([\s\S]*?splitMaterialComposerNodeByAttachments/,
  "El guardado debe detectar archivos insertados dentro de negrita, cursiva o tamaño."
);
assert.match(
  materialEditorSource,
  /function openMaterialEditor\([\s\S]*?openMaterialIds\.delete\([\s\S]*?renderMaterials\(\)/,
  "Al editar un material expandido debe cerrarse su vista para no mostrar el mismo contenido duplicado."
);
assert.match(
  materialEditorSource,
  /function\s+insertMaterialNotation\s*\(/,
  "Debe haber una acción para insertar figuras musicales en el cursor actual."
);
assert.match(
  materialEditorSource,
  /function\s+changeMaterialIndentSpaces\s*\([\s\S]*?createTextNode\("\\u00a0"\)/,
  "La sangría debe agregar o quitar espacios reales, no aplicar un bloque de formato grande."
);
assert.match(
  materialEditorSource,
  /function\s+getSelectedMaterialLineBreaks\s*\(/,
  "Al seleccionar varias líneas, la sangría debe aplicarse línea por línea."
);
assert.match(
  materialFormattingSource,
  /function\s+getMaterialIndentRepeatDelay\s*\(/,
  "La repetición de sangría debe acelerar mediante una función pura que pueda probarse."
);
const { getMaterialIndentRepeatDelay } = loadPureFunctions(
  "src/materials-formatting.js",
  ["getMaterialIndentRepeatDelay"]
);
assert.ok(getMaterialIndentRepeatDelay(10) < getMaterialIndentRepeatDelay(0));
assert.ok(getMaterialIndentRepeatDelay(40) <= 25);
assert.match(
  materialEditorSource,
  /function\s+executeMaterialKeyboardShortcut\s*\(/,
  "Los atajos de teclado deben tener un despachador explícito."
);
assert.match(
  materialEditorSource,
  /material-inline-attachment-label/,
  "La etiqueta de un adjunto inline debe poder limitarse a la altura de un renglón."
);

const materialViewSource = readFileSync(
  join(srcDir, "materials-view.js"),
  "utf8"
);

assert.match(
  materialViewSource,
  /function formatMaterialAudioTime\([\s\S]*?padStart\([\s\S]*?return hours/,
  "El tiempo del audio debe mostrarse en mm:ss y hh:mm:ss cuando corresponda."
);
const { formatMaterialAudioTime } = loadPureFunctions(
  "src/materials-view.js",
  ["formatMaterialAudioTime"]
);
assert.equal(formatMaterialAudioTime(0), "00:00");
assert.equal(formatMaterialAudioTime(61), "01:01");
assert.equal(formatMaterialAudioTime(3605), "1:00:05");
assert.equal(formatMaterialAudioTime(Number.NaN), "00:00");

const {
  MATERIAL_AUDIO_SPEED_PRESETS,
  getMaterialAudioPlaybackRate,
  setMaterialAudioPlaybackRate
} = loadPureFunctions(
  "src/materials-view.js",
  [
    "MATERIAL_AUDIO_SPEED_PRESETS",
    "getMaterialAudioPlaybackRate",
    "setMaterialAudioPlaybackRate"
  ]
);
assert.deepEqual(
  Array.from(MATERIAL_AUDIO_SPEED_PRESETS),
  [25, 50, 75, 100, 125, 150, 175, 200]
);
assert.equal(getMaterialAudioPlaybackRate(25), 0.25);
assert.equal(getMaterialAudioPlaybackRate(75), 0.75);
assert.equal(getMaterialAudioPlaybackRate(133.5), 1.335);
assert.equal(getMaterialAudioPlaybackRate(200), 2);
assert.equal(getMaterialAudioPlaybackRate(24), null);
assert.equal(getMaterialAudioPlaybackRate(201), null);
assert.equal(getMaterialAudioPlaybackRate(Number.NaN), null);
const audioRateStub = { playbackRate: 1 };
assert.equal(setMaterialAudioPlaybackRate(audioRateStub, 75), true);
assert.equal(audioRateStub.playbackRate, 0.75);
assert.equal(audioRateStub.preservesPitch, true);
assert.equal(audioRateStub.mozPreservesPitch, true);
assert.equal(audioRateStub.webkitPreservesPitch, true);

assert.match(
  materialViewSource,
  /data-material-audio-play[\s\S]*?getAttachmentAccessUrl\("material_attachments"[\s\S]*?player\.src\s*=\s*audioUrl/,
  "El audio debe cargar una URL firmada de forma perezosa al interactuar."
);
assert.match(
  materialViewSource,
  /data-material-audio-details[\s\S]*?data-material-audio-panel[\s\S]*?data-material-audio-seek/,
  "Al tocar el nombre del audio deben aparecer el tiempo y el control de posición."
);
assert.match(
  materialViewSource,
  /'<span class="material-view-text material-rich-text">/,
  "Los bloques de texto guardados deben poder compartir renglón con sus adjuntos."
);
assert.doesNotMatch(
  materialViewSource,
  /material-attachment-card material-attachment-audio/,
  "Los audios guardados no deben volver a convertirse en tarjetas grandes debajo del texto."
);
assert.match(
  materialViewSource,
  /data-material-audio-speed[\s\S]*?<option value="25">25%<\/option>[\s\S]*?<option value="200">200%<\/option>[\s\S]*?data-material-audio-speed-custom/,
  "El panel de audio debe exponer las velocidades predefinidas y aceptar un porcentaje personalizado."
);
assert.match(
  materialViewSource,
  /preservesPitch[\s\S]*?mozPreservesPitch[\s\S]*?webkitPreservesPitch[\s\S]*?player\.playbackRate\s*=\s*rate/,
  "El ajuste de velocidad debe conservar la afinación en navegadores que implementan esos controles."
);
assert.match(
  materialViewSource,
  /data-download-attachment[\s\S]*?getAttachmentAccessUrl\([\s\S]*?"material_attachments"[\s\S]*?download:\s*true/,
  "Todos los archivos adjuntos a Materiales, también audios, deben poder descargarse con su nombre."
);
const proposalContentSource = readFileSync(join(srcDir, "proposals-content.js"), "utf8");
const proposalViewSource = readFileSync(join(srcDir, "proposals-view.js"), "utf8");
assert.match(
  proposalContentSource,
  /data-download-proposal-attachment/,
  "Los archivos de Propuestas deben ofrecer una acción de descarga."
);
assert.match(
  proposalViewSource,
  /data-download-proposal-attachment[\s\S]*?getAttachmentAccessUrl\([\s\S]*?"proposal_attachments"[\s\S]*?download:\s*true/,
  "La descarga de archivos de Propuestas debe usar una URL firmada que fuerce la descarga."
);
assert.match(
  commentsViewSource,
  /data-download-comment-attachment[\s\S]*?getAttachmentAccessUrl\([\s\S]*?"comment_attachments"[\s\S]*?download:\s*true/,
  "Todos los archivos adjuntos a comentarios, incluidos los audios, deben poder descargarse."
);
assert.match(
  materialViewSource,
  /function closeMaterialAudioPopovers\(/,
  "Los controles de audio flotantes deben cerrarse al reabrir o volver a renderizar Materiales."
);
assert.match(
  materialViewSource,
  /function seekMaterialAudioPlayerToTime\([\s\S]*?materialAudioPendingSeek[\s\S]*?function selectMaterialAudioMarker\([\s\S]*?querySelectorAll\("\[data-material-audio\]"\)/,
  "Un marcador debe sincronizar el punto de reproducción de los audios de Materiales."
);
assert.match(
  materialViewSource,
  /function getMaterialAudioAttachmentsForCurrentSong\([\s\S]*?getAllCurrentMaterialAttachments\(\)[\s\S]*?isMaterialAudioAttachment/,
  "El destino de un marcador debe incluir también los audios adjuntos a Materiales que estén plegados."
);

assert.match(
  materialViewSource,
  /function isMaterialAudioAttachment\([\s\S]*?storage_path[\s\S]*?local:/,
  "La vista debe identificar como audio los adjuntos cuyo storage_path usa la clave local."
);
assert.match(
  materialViewSource,
  /function selectMaterialAudioMarker\([\s\S]*?getMaterialAudioAttachmentsForCurrentSong\(\)[\s\S]*?ensureMaterialAudioSourceForMarker[\s\S]*?waitForMaterialAudioMetadata/,
  "Al activar un marcador se deben cargar los metadatos bajo demanda para posicionar todos los audios de la canción."
);
assert.match(
  materialViewSource,
  /materialAudioSeekEnginePool[\s\S]*?disposeMaterialAudioSeekEnginePool/,
  "Los motores temporales para audios de Materiales plegados deben liberarse al cambiar de canción."
);
assert.match(
  materialViewSource,
  /if \(positioned && wasPlaying && player\.paused\)[\s\S]*?player\.play\(\)/,
  "Si un audio que ya sonaba necesita renovar su URL, debe intentar continuar; los audios pausados no deben arrancar solos."
);
assert.match(
  materialViewSource,
  /materialAudioMarkerSelectionVersion[\s\S]*?selectionVersion !== materialAudioMarkerSelectionVersion/,
  "Un clic posterior sobre otro marcador debe prevalecer si la carga del anterior termina más tarde."
);
assert.match(
  materialFormattingSource,
  /classList\?\.contains\(\s*"material-audio-marker"/,
  "El sanitizador y serializador deben preservar el nodo especial del marcador, sin confiar en HTML arbitrario."
);
assert.match(
  materialEditorSource,
  /function getCurrentMaterialAudioMarkerSeconds\([\s\S]*?document\.activeElement\?\.closest\?\.\("\[data-material-inline-audio\]"\)[\s\S]*?querySelectorAll\("\[data-material-inline-audio\] audio\[data-material-audio\]"\)[\s\S]*?playingPlayers\.some\([\s\S]*?reference\.currentTime/,
  "La inserción debe tomar el tiempo del control de audio enfocado o del único reproductor activo."
);
assert.match(
  materialEditorSource,
  /function insertMaterialAudioMarker\([\s\S]*?getCurrentMaterialAudioMarkerSeconds\(\)[\s\S]*?window\.prompt[\s\S]*?insertMaterialNodeAtSelection/,
  "El editor debe insertar el tiempo de reproducción en la posición del cursor y conservar la entrada manual como alternativa."
);
assert.doesNotMatch(
  materialEditorSource,
  /marker\.title = ["']Marcador de audio/,
  "El marcador del editor debe mostrar solo el tiempo; el nombre de la sección queda como texto normal."
);
assert.match(
  readFileSync(join(root, "index.html"), "utf8"),
  /id="materialAudioMarkerBtn"/,
  "La barra del editor debe exponer la herramienta de insertar marcadores."
);

const materialToolbarHtml = readFileSync(join(root, "index.html"), "utf8");
assert.match(
  materialToolbarHtml,
  /id="materialNoteSixteenthBtn"[\s\S]*?id="materialNoteEighthBtn"[\s\S]*?id="materialNoteQuarterBtn"[\s\S]*?id="materialNoteHalfBtn"[\s\S]*?id="materialNoteWholeBtn"/,
  "La barra de Materiales debe ofrecer semicorchea, corchea, negra, blanca y redonda en ese orden."
);
assert.match(
  materialToolbarHtml,
  /id="materialRestSixteenthBtn"[\s\S]*?id="materialRestEighthBtn"[\s\S]*?id="materialRestQuarterBtn"[\s\S]*?id="materialRestHalfBtn"[\s\S]*?id="materialRestWholeBtn"/,
  "La barra de Materiales debe ofrecer los cinco silencios en el mismo orden."
);
assert.match(
  materialToolbarHtml,
  /id="materialNotationDotBtn"[^>]*aria-pressed="false"[\s\S]*?id="materialAudioMarkerBtn"/,
  "La barra debe incluir un control accesible de puntillo y conservar el marcador de audio."
);

const { getMaterialNotationSymbol } = loadPureFunctions(
  "src/materials-formatting.js",
  ["getMaterialNotationSymbol"]
);
const materialNotationTestCases = [
  ["noteSixteenth", "\u{1D161}"],
  ["noteEighth", "\u{1D160}"],
  ["noteQuarter", "\u{1D15F}"],
  ["noteHalf", "\u{1D15E}"],
  ["noteWhole", "\u{1D15D}"],
  ["restSixteenth", "\u{1D13F}"],
  ["restEighth", "\u{1D13E}"],
  ["restQuarter", "\u{1D13D}"],
  ["restHalf", "\u{1D13C}"],
  ["restWhole", "\u{1D13B}"]
];
for (const [notationKey, expectedSymbol] of materialNotationTestCases) {
  assert.equal(getMaterialNotationSymbol(notationKey), expectedSymbol,
    "Debe devolver el símbolo musical correcto para " + notationKey + ".");
  assert.equal(getMaterialNotationSymbol(notationKey, true), expectedSymbol + "\u{1D16D}",
    "Debe añadir el puntillo a " + notationKey + ".");
}
assert.equal(getMaterialNotationSymbol("unknownNotation"), "",
  "Una clave de figura desconocida no debe insertar texto.");
const {
  getMaterialNotationSvgMarkup,
  getMaterialNotationHtml,
  getMaterialNotationInfoFromLegacySymbol,
  renderMaterialNotationTextHtml
} = loadPureFunctions(
  "src/materials-formatting.js",
  [
    "getMaterialNotationSvgMarkup",
    "getMaterialNotationHtml",
    "getMaterialNotationInfoFromLegacySymbol",
    "renderMaterialNotationTextHtml"
  ]
);

for (const [notationKey] of materialNotationTestCases) {
  assert.match(
    getMaterialNotationSvgMarkup(notationKey),
    /^<svg[\s\S]*<\/svg>$/,
    "La figura " + notationKey + " debe dibujarse con SVG y no depender de una fuente musical instalada."
  );
  assert.match(
    getMaterialNotationHtml(notationKey, true),
    /class="material-notation-symbol"[^>]*data-material-dotted="true"/,
    "La figura " + notationKey + " debe conservar el puntillo en su representación vectorial."
  );
}
assert.match(
  getMaterialNotationSvgMarkup("noteQuarter"),
  /stroke-width="2\.8"/,
  "El trazo de la figura debe tener un grosor consistente con el grosor visual de las letras."
);
assert.equal(getMaterialNotationSvgMarkup("unknownNotation"), "");
assert.equal(getMaterialNotationHtml("unknownNotation"), "");

const legacyNotation = getMaterialNotationInfoFromLegacySymbol(String.fromCodePoint(0x1D161));
assert.equal(legacyNotation.notationKey, "noteSixteenth");
assert.equal(legacyNotation.dotted, false);

const legacyDottedRest = getMaterialNotationInfoFromLegacySymbol(
  String.fromCodePoint(0x1D13C) + String.fromCodePoint(0x1D16D)
);
assert.equal(legacyDottedRest.notationKey, "restHalf");
assert.equal(legacyDottedRest.dotted, true);

const legacyPair = getMaterialNotationInfoFromLegacySymbol("♫");
assert.equal(legacyPair.notationKey, "noteEighthPair");
assert.equal(getMaterialNotationInfoFromLegacySymbol("x"), null);

const legacyEighth = String.fromCodePoint(0x1D160);
const renderedOldMaterial = renderMaterialNotationTextHtml(
  "Antes: " + legacyEighth + "  " + legacyEighth + " y después"
);
assert.match(renderedOldMaterial, /data-material-notation="noteEighthPair"/,
  "Un material antiguo debe convertir dos corcheas en un icono vectorial unido.");
assert.doesNotMatch(renderedOldMaterial, /𝅘𝅥𝅮/,
  "La visualización antigua no debe depender del glifo musical que puede faltar en el sistema.");
assert.match(
  renderMaterialNotationTextHtml(String.fromCodePoint(0x1D15F) + String.fromCodePoint(0x1D16D)),
  /data-material-dotted="true"/,
  "Las figuras antiguas con puntillo deben conservar el puntillo al renderizarse como SVG."
);

assert.match(materialEditorSource,
  /function insertMaterialNotation\([\s\S]*?materialNotationDotPending[\s\S]*?createMaterialNotationElement/,
  "La inserción de figuras debe consultar el estado del puntillo y crear un icono vectorial.");
assert.match(materialEditorSource,
  /function insertMaterialNotation\([\s\S]*?combineAdjacentMaterialNotationPairsAtCaret\(editor,\s*insertedNotation\)/,
  "Al insertar una figura, el editor debe recomponer las parejas consecutivas de corcheas y semicorcheas.");
assert.match(materialEditorSource, /setMaterialNotationDotPending\(false\)/,
  "El puntillo debe desactivarse tras insertar la siguiente figura o silencio.");
assert.match(materialEditorSource,
  /function clearMaterialFormatting\([\s\S]*?setMaterialNotationDotPending\(false\)/,
  "Alt+0 debe desactivar el puntillo además de restablecer el formato.");
assert.match(
  readFileSync(join(root, "index.html"), "utf8"),
  /id="metronomeVolumeInput"[\s\S]*?min="50"[\s\S]*?max="200"/,
  "El volumen del metrónomo debe ser ajustable con un límite máximo definido."
);
assert.match(
  readFileSync(join(srcDir, "styles.css"), "utf8"),
  /\.material-inline-attachment\s*\{[\s\S]*?height:\s*1\.2em/,
  "Un adjunto inline no debe alterar la altura vertical de un renglón."
);
const materialNotationCss = readFileSync(join(srcDir, "styles.css"), "utf8");
assert.match(
  materialNotationCss,
  /\.material-note-btn\s*\{[\s\S]*?font-size:\s*24px/,
  "Los botones de figuras y silencios deben mostrarse más grandes."
);
assert.match(
  materialNotationCss,
  /\.material-notation-symbol\s*\{[\s\S]*?width:\s*\.96em[\s\S]*?height:\s*\.96em[\s\S]*?vertical-align:\s*-\.145em/,
  "Las figuras dentro del renglón deben tener altura visual similar a una mayúscula y apoyar la nota en la línea base."
);
assert.match(
  materialNotationCss,
  /\.material-notation-symbol\[data-material-notation="noteHalf"\]\s*\{[\s\S]*?height:\s*\.9em[\s\S]*?vertical-align:\s*-\.096em/,
  "La blanca debe compensar el contorno más grueso para apoyar su nota en la línea base."
);
assert.match(
  materialNotationCss,
  /\.material-notation-symbol\[data-material-notation="noteWhole"\]\s*\{[\s\S]*?vertical-align:\s*-\.133em/,
  "La redonda debe apoyar su cabeza en la misma línea base."
);
assert.match(
  materialNotationCss,
  /\.material-notation-symbol\[data-material-notation\$="Pair"\]\s*\{[\s\S]*?width:\s*\.925em[\s\S]*?height:\s*\.82em[\s\S]*?vertical-align:\s*-\.106em/,
  "Las parejas deben mantener una altura similar a la mayúscula y apoyar sus cabezas en la línea base."
);
assert.match(
  materialNotationCss,
  /\.material-notation-svg\s*\{[\s\S]*?height:\s*100%/,
  "Los símbolos de los materiales deben usar un dibujo vectorial independiente de las fuentes del sistema."
);

const {
  normalizeSongGenres,
  formatSongGenres
} = loadPureFunctions(
  "src/songs-data.js",
  ["normalizeSongGenres", "formatSongGenres"]
);

assert.deepEqual(
  Array.from(normalizeSongGenres("Rock, Worship, rock,  Worship ")),
  ["Rock", "Worship"]
);

assert.deepEqual(
  Array.from(normalizeSongGenres(["Balada", " balada ", "", null, "Rock"])),
  ["Balada", "Rock"]
);

assert.equal(
  formatSongGenres(["Balada", " Rock ", "balada"]),
  "Balada, Rock"
);


// Regression coverage for the WITH ORDINALITY migration.
const ordinalityMigrationPath = join(
  root,
  "supabase/migrations/20261008225003_fix_json_recordset_ordinality.sql"
);
const ordinalityMigration = readFileSync(
  ordinalityMigrationPath,
  "utf8"
);

for (const functionName of [
  "replace_material_blocks",
  "replace_comment_blocks",
  "replace_proposal_blocks",
  "replace_band_list_items"
]) {
  assert.match(
    ordinalityMigration,
    new RegExp("create\\s+or\\s+replace\\s+function\\s+public\\." + functionName + "\\b", "i"),
    functionName + " debe corregirse en la migración."
  );
}

assert.equal(
  (ordinalityMigration.match(/jsonb_array_elements\([\s\S]*?with ordinality/gi) || []).length,
  4,
  "Las cuatro RPC deben obtener la posición mediante jsonb_array_elements WITH ORDINALITY."
);
assert.doesNotMatch(
  ordinalityMigration,
  /jsonb_to_recordset[\s\S]{0,180}with ordinality/i,
  "La migración no debe conservar el patrón JSON recordset + WITH ORDINALITY inválido."
);
assert.match(
  ordinalityMigration,
  /revoke execute on function public\.replace_material_blocks\(uuid, jsonb\) from public, anon/i,
  "La corrección debe conservar el acceso restringido de la RPC de Materiales."
);

// Exercise the compensation routine with mocked persistence calls.
const materialSaveSource = readFileSync(
  join(srcDir, "materials-save.js"),
  "utf8"
);
const materialSaveCalls = [];
const materialSaveContext = {
  document: {
    getElementById() {
      return { addEventListener() {} };
    }
  },
  supabaseClient: {
    storage: {
      from(bucket) {
        materialSaveCalls.push(["storage.from", bucket]);
        return {
          async remove(paths) {
            materialSaveCalls.push(["storage.remove", [...paths]]);
            return { error: null };
          }
        };
      }
    }
  },
  deleteMaterialAttachment: async (_client, attachmentId) => {
    materialSaveCalls.push(["deleteAttachment", attachmentId]);
    return { error: null };
  },
  deleteMaterial: async (_client, materialId) => {
    materialSaveCalls.push(["deleteMaterial", materialId]);
    return { error: null };
  },
  updateMaterial: async (_client, materialId, patch) => {
    materialSaveCalls.push(["updateMaterial", materialId, patch]);
    return { error: null };
  },
  console,
  Set
};
vm.runInNewContext(
  materialSaveSource + "\nglobalThis.__materialSaveTest = { cleanupFailedMaterialSave, getMaterialSaveFailureNotice };",
  materialSaveContext,
  { filename: "src/materials-save.js" }
);

const newMaterialCleanupErrors =
  await materialSaveContext.__materialSaveTest.cleanupFailedMaterialSave({
    materialId: "new-material",
    wasNew: true,
    originalMaterial: null,
    createdAttachmentIds: ["attachment-1", "attachment-2"],
    uploadedStoragePaths: ["band/material/file-1.wav", "band/material/file-2.wav", "band/material/file-1.wav"]
  });

assert.deepEqual(Array.from(newMaterialCleanupErrors), []);
assert.deepEqual(
  materialSaveCalls.filter(call => call[0] === "storage.remove")[0],
  ["storage.remove", ["band/material/file-1.wav", "band/material/file-2.wav"]],
  "La compensación debe deduplicar rutas de almacenamiento antes de eliminarlas."
);
assert.deepEqual(
  materialSaveCalls.filter(call => call[0] === "deleteAttachment").map(call => call[1]),
  ["attachment-2", "attachment-1"],
  "La compensación debe eliminar únicamente los adjuntos nuevos en orden inverso."
);
assert.deepEqual(
  materialSaveCalls.filter(call => call[0] === "deleteMaterial"),
  [["deleteMaterial", "new-material"]],
  "Si falla un material nuevo, la compensación debe eliminar el registro incompleto."
);

materialSaveCalls.length = 0;
const editedMaterialCleanupErrors =
  await materialSaveContext.__materialSaveTest.cleanupFailedMaterialSave({
    materialId: "existing-material",
    wasNew: false,
    originalMaterial: { name: "Nombre anterior", content: "Texto anterior" },
    createdAttachmentIds: ["new-attachment"],
    uploadedStoragePaths: []
  });

assert.deepEqual(Array.from(editedMaterialCleanupErrors), []);
const materialRestoreCalls = materialSaveCalls.filter(
  call => call[0] === "updateMaterial"
);
assert.equal(materialRestoreCalls.length, 1);
assert.equal(materialRestoreCalls[0][1], "existing-material");
assert.equal(materialRestoreCalls[0][2].name, "Nombre anterior");
assert.equal(materialRestoreCalls[0][2].content, "Texto anterior");
assert.equal(
  materialSaveCalls.some(call => call[0] === "deleteMaterial"),
  false,
  "Un fallo editando no debe borrar el material preexistente."
);

assert.match(
  materialSaveSource,
  /uploadedStoragePaths\.push\(storagePath\)/,
  "Cada archivo nuevo debe rastrearse para limpiar si falla el guardado."
);
assert.ok(
  (materialSaveSource.match(/cleanupFailedMaterialSave\(\{/g) || []).length >= 4,
  "Los errores al registrar enlaces, subir archivos, registrar adjuntos y persistir bloques deben activar compensación."
);

assert.equal(
  materialSaveContext.__materialSaveTest.getMaterialSaveFailureNotice("Error original", []),
  "Error original Se revirtieron los cambios parciales."
);

materialSaveContext.supabaseClient.storage.from = () => ({
  async remove() {
    throw new Error("storage unavailable");
  }
});
materialSaveContext.deleteMaterialAttachment = async () => {
  throw new Error("attachment delete unavailable");
};
materialSaveContext.deleteMaterial = async () => {
  throw new Error("material delete unavailable");
};

const incompleteCleanupErrors =
  await materialSaveContext.__materialSaveTest.cleanupFailedMaterialSave({
    materialId: "failed-new-material",
    wasNew: true,
    originalMaterial: null,
    createdAttachmentIds: ["failed-attachment"],
    uploadedStoragePaths: ["band/material/failed.wav"]
  });

assert.equal(
  incompleteCleanupErrors.length,
  3,
  "La compensación debe seguir con los siguientes pasos incluso si almacenamiento o eliminación de registros falla."
);
assert.ok(
  incompleteCleanupErrors.some(message => message.includes("storage unavailable"))
);
assert.ok(
  incompleteCleanupErrors.some(message => message.includes("attachment delete unavailable"))
);
assert.ok(
  incompleteCleanupErrors.some(message => message.includes("material delete unavailable"))
);


// Simulate the complete save flow with a deterministic Supabase stub.
async function runMaterialSaveScenario(options = {}) {
  const calls = [];
  const notices = [];
  const originalMaterial = {
    id: "existing-material",
    name: "Título anterior",
    content: "Contenido anterior",
    attachments: options.existingAttachments || []
  };
  const pendingAttachments = options.pendingAttachments || {};
  let attachmentSequence = 1;
  const attachmentResponses = [...(options.attachmentResponses || [])];
  const materialId = options.existing ? originalMaterial.id : "new-material";
  const storage = {
    from(bucket) {
      return {
        async upload(path, file) {
          calls.push(["upload", bucket, path, file.name]);
          if (options.throwUploadError) {
            throw new Error(options.throwUploadError);
          }
          return options.uploadError
            ? { error: { message: options.uploadError } }
            : { error: null };
        },
        async remove(paths) {
          calls.push(["removeStorage", bucket, [...paths]]);
          return options.removeStorageError
            ? { error: { message: options.removeStorageError } }
            : { error: null };
        }
      };
    }
  };
  const context = {
    currentBand: options.missingContext ? null : { id: "band-1" },
    currentSong: { id: "song-1" },
    currentUser: { id: "user-1" },
    editingMaterialId: options.existing ? materialId : null,
    currentMaterials: options.existing ? [originalMaterial] : [],
    materialDraftInitialAttachmentIds: new Set(
      (options.existingAttachments || []).map(attachment => attachment.id)
    ),
    materialPendingAttachments: pendingAttachments,
    openMaterialIds: new Set(),
    supabaseClient: { storage },
    crypto: { randomUUID: () => "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa" },
    document: {
      getElementById(id) {
        if (id === "materialName") {
          return { value: options.name || "Material de prueba" };
        }
        return { addEventListener() {} };
      }
    },
    collectMaterialComposerBlocks: () => options.blocks || [
      { block_type: "text", content: "Texto de prueba" }
    ],
    collectMaterialLegacyText: blocks => blocks
      .filter(block => block.block_type === "text")
      .map(block => block.content || "")
      .join("\\n\\n")
      .trim(),
    createMaterial: async (_client, data) => {
      calls.push(["createMaterial", data]);
      return { data: { id: materialId }, error: null };
    },
    updateMaterial: async (_client, id, data) => {
      calls.push(["updateMaterial", id, data]);
      return options.updateError
        ? { error: { message: options.updateError } }
        : { error: null };
    },
    createMaterialAttachment: async (_client, data) => {
      calls.push(["createAttachment", data]);
      if (attachmentResponses.length) {
        return attachmentResponses.shift();
      }
      const id = "attachment-" + attachmentSequence++;
      return { data: { id }, error: null };
    },
    deleteMaterialAttachment: async (_client, id) => {
      calls.push(["deleteAttachment", id]);
      return options.deleteAttachmentError
        ? { error: { message: options.deleteAttachmentError } }
        : { error: null };
    },
    deleteMaterial: async (_client, id) => {
      calls.push(["deleteMaterial", id]);
      return options.deleteMaterialError
        ? { error: { message: options.deleteMaterialError } }
        : { error: null };
    },
    replaceMaterialBlocks: async (_client, id, blocks) => {
      calls.push(["replaceBlocks", id, blocks]);
      if (options.throwBlocksError) {
        throw new Error(options.throwBlocksError);
      }
      return options.blocksError
        ? { error: { message: options.blocksError } }
        : { error: null };
    },
    sanitizeStorageFileName: name => name.replaceAll(" ", "_"),
    getMaterialFileMimeType: file => file.type || null,
    assertStorageQuotaCanUpload: async () => {},
    getStorageQuotaUploadErrorMessage: error => {
      const message = String(error?.message || error || "");
      return /BandaBase (?:alcanzó|bloqueó)|límite de almacenamiento/i.test(message)
        ? message
        : "";
    },
    isMaterialAudioFile: file => String(file.type || "").startsWith("audio/"),
    uploadLocalMaterialAudio: async (id, file, mimeType) => {
      calls.push(["uploadLocalAudio", id, file.name, mimeType]);
      if (options.localUploadError) {
        throw new Error(options.localUploadError);
      }
      return { ok: true };
    },
    deleteLocalMaterialAttachment: async id => {
      calls.push(["deleteLocalAudio", id]);
      if (options.deleteLocalAudioError) {
        throw new Error(options.deleteLocalAudioError);
      }
      return { deleted: true, local_file_deleted: true };
    },
    showNotice: (message, type) => notices.push([message, type]),
    hideMaterialForm: () => calls.push(["hideForm"]),
    loadMaterials: async () => calls.push(["loadMaterials"]),
    console,
    Set
  };

  vm.runInNewContext(
    materialSaveSource + "\nglobalThis.__runMaterialSaveTest = saveMaterialDraft;",
    context,
    { filename: "src/materials-save.js" }
  );

  await context.__runMaterialSaveTest();
  return { calls, notices, originalMaterial };
}

const fileBlocks = [
  { block_type: "text", content: "Antes del archivo" },
  { block_type: "attachment", pendingKey: "pending-file" },
  { block_type: "text", content: "Entre los recursos" },
  { block_type: "attachment", pendingKey: "pending-link" },
  { block_type: "text", content: "Después del enlace" }
];
const successSave = await runMaterialSaveScenario({
  blocks: fileBlocks,
  pendingAttachments: {
    "pending-file": {
      kind: "file",
      file: { name: "ensayo audio.wav", type: "audio/wav" }
    },
    "pending-link": {
      kind: "link",
      name: "Video de referencia",
      url: "https://www.youtube.com/watch?v=ejemplo"
    }
  }
});
const successPersistedBlocks = successSave.calls.find(
  call => call[0] === "replaceBlocks"
)[2];
assert.equal(successPersistedBlocks.length, 5);
assert.deepEqual(
  Array.from(successPersistedBlocks, block => block.position),
  [0, 1, 2, 3, 4],
  "Texto, archivo y enlace deben conservar el orden de composición."
);
assert.deepEqual(
  Array.from(successPersistedBlocks, block => block.block_type),
  ["text", "attachment", "text", "attachment", "text"]
);
assert.equal(
  successSave.calls.filter(call => call[0] === "createAttachment").length,
  2,
  "El guardado normal debe registrar tanto el archivo como el enlace."
);
assert.equal(
  successSave.calls.some(call => call[0] === "upload"),
  false,
  "Los audios nuevos de Materiales no deben subirse a Supabase Storage."
);
assert.equal(
  successSave.calls.filter(call => call[0] === "uploadLocalAudio").length,
  1,
  "Cada audio nuevo de Materiales debe subirse a la biblioteca local."
);
assert.match(
  successSave.calls.find(call => call[0] === "createAttachment")[1].storage_path,
  /^local:[a-f0-9]{32}\.wav$/,
  "El registro del audio debe apuntar a una clave local opaca."
);
assert.equal(
  successSave.calls.some(call => call[0] === "removeStorage" || call[0] === "deleteMaterial"),
  false,
  "Una operación exitosa no debe activar la compensación."
);
assert.deepEqual(successSave.notices, [["Material agregado.", "success"]]);

const missingPendingAttachmentSave = await runMaterialSaveScenario({
  blocks: [
    { block_type: "text", content: "Letra en negrita" },
    { block_type: "attachment", pendingKey: "missing-audio" }
  ],
  pendingAttachments: {}
});

assert.equal(
  missingPendingAttachmentSave.notices[0][1],
  "error",
  "Si falta el archivo asociado a un bloque, no debe mostrarse un falso éxito."
);
assert.match(
  missingPendingAttachmentSave.notices[0][0],
  /No se encontró el archivo adjunto pendiente/
);
assert.equal(
  missingPendingAttachmentSave.calls.some(call => call[0] === "replaceBlocks"),
  false,
  "No debe guardarse la versión que omite un adjunto pendiente."
);
assert.deepEqual(
  missingPendingAttachmentSave.calls.filter(call => call[0] === "deleteMaterial"),
  [["deleteMaterial", "new-material"]],
  "Si el nuevo material no puede guardar uno de sus adjuntos, el registro incompleto debe revertirse."
);
assert.equal(
  missingPendingAttachmentSave.calls.some(call => call[0] === "loadMaterials"),
  false
);


const newSaveRollback = await runMaterialSaveScenario({
  blocks: [
    { block_type: "text", content: "Texto antes" },
    { block_type: "attachment", pendingKey: "pending-file" },
    { block_type: "text", content: "Texto después" }
  ],
  pendingAttachments: {
    "pending-file": {
      kind: "file",
      file: { name: "archivo.wav", type: "audio/wav" }
    }
  },
  blocksError: "WITH ORDINALITY cannot be used with a column definition list"
});
assert.equal(
  newSaveRollback.calls.some(call => call[0] === "removeStorage"),
  false,
  "Un audio local no debe intentar borrarse de Supabase Storage."
);
assert.deepEqual(
  newSaveRollback.calls.filter(call => call[0] === "deleteLocalAudio").map(call => call[1]),
  ["attachment-1"],
  "La compensación debe borrar la copia local del audio."
);
assert.deepEqual(
  newSaveRollback.calls.filter(call => call[0] === "deleteMaterial"),
  [["deleteMaterial", "new-material"]]
);
assert.match(newSaveRollback.notices[0][0], /Se revirtieron los cambios parciales/);
assert.equal(
  newSaveRollback.calls.some(call => call[0] === "loadMaterials"),
  false,
  "No debe recargarse como exitoso un material nuevo cuyo reemplazo de bloques falló."
);

const editSaveRollback = await runMaterialSaveScenario({
  existing: true,
  blocks: [
    { block_type: "text", content: "Contenido editado" },
    { block_type: "attachment", pendingKey: "pending-file" }
  ],
  pendingAttachments: {
    "pending-file": {
      kind: "file",
      file: { name: "archivo nuevo.wav", type: "audio/wav" }
    }
  },
  blocksError: "RPC failure"
});
assert.equal(
  editSaveRollback.calls.some(call => call[0] === "deleteMaterial"),
  false,
  "Un fallo editando nunca debe eliminar el material existente."
);
const editRestore = editSaveRollback.calls.filter(call => call[0] === "updateMaterial").at(-1);
assert.equal(editRestore[1], "existing-material");
assert.equal(editRestore[2].name, "Título anterior");
assert.equal(editRestore[2].content, "Contenido anterior");
assert.equal(
  editSaveRollback.calls.filter(call => call[0] === "deleteLocalAudio").length,
  1,
  "Solo se debe limpiar la copia local del audio creado por el intento fallido."
);

const uploadFailureRollback = await runMaterialSaveScenario({
  blocks: [
    { block_type: "attachment", pendingKey: "pending-file" }
  ],
  pendingAttachments: {
    "pending-file": {
      kind: "file",
      file: { name: "fallará.pdf", type: "application/pdf" }
    }
  },
  uploadError: "upload rejected"
});
assert.ok(
  uploadFailureRollback.calls.some(call => call[0] === "removeStorage"),
  "Un fallo al subir debe intentar eliminar cualquier objeto parcial."
);
assert.equal(
  uploadFailureRollback.calls.some(call => call[0] === "createAttachment"),
  false
);
assert.ok(
  uploadFailureRollback.calls.some(call => call[0] === "deleteMaterial"),
  "El material nuevo debe borrarse si la subida falla."
);

const localAudioUploadFailureRollback = await runMaterialSaveScenario({
  blocks: [
    { block_type: "attachment", pendingKey: "pending-file" }
  ],
  pendingAttachments: {
    "pending-file": {
      kind: "file",
      file: { name: "host-apagado.flac", type: "audio/flac" }
    }
  },
  localUploadError: "No se pudo conectar con la biblioteca local."
});
assert.equal(
  localAudioUploadFailureRollback.calls.some(call => call[0] === "upload"),
  false,
  "Un audio nuevo no debe intentar una subida alternativa a Storage."
);
assert.ok(
  localAudioUploadFailureRollback.calls.some(call => call[0] === "uploadLocalAudio"),
  "El guardado de audio debe intentar enviarlo al servidor local."
);
assert.ok(
  localAudioUploadFailureRollback.calls.some(call => call[0] === "deleteLocalAudio"),
  "Si falla la subida local, debe intentar limpiar el registro y el archivo local parcial."
);
assert.match(
  localAudioUploadFailureRollback.notices[0][0],
  /biblioteca local/,
  "El fallo de la biblioteca local debe comunicarse de forma explícita."
);

const rejectedUploadRollback = await runMaterialSaveScenario({
  blocks: [
    { block_type: "attachment", pendingKey: "pending-file" }
  ],
  pendingAttachments: {
    "pending-file": {
      kind: "file",
      file: { name: "corte-red.pdf", type: "application/pdf" }
    }
  },
  throwUploadError: "network request failed"
});
assert.ok(
  rejectedUploadRollback.calls.some(call => call[0] === "removeStorage"),
  "Si la subida rechaza su promesa, también se debe intentar limpiar el objeto parcial."
);
assert.ok(
  rejectedUploadRollback.calls.some(call => call[0] === "deleteMaterial"),
  "Si la subida lanza una excepción, debe eliminarse el registro incompleto del material nuevo."
);
assert.match(
  rejectedUploadRollback.notices[0][0],
  /network request failed/,
  "El error de red rechazado debe ser visible, no dejar el formulario silenciosamente en edición."
);
assert.equal(
  rejectedUploadRollback.calls.some(call => call[0] === "hideForm" || call[0] === "loadMaterials"),
  false,
  "Un guardado fallido no debe cerrar el editor ni presentarse como exitoso."
);

const missingSaveContext = await runMaterialSaveScenario({
  missingContext: true
});
assert.equal(
  missingSaveContext.notices[0][1],
  "error",
  "Si falta la sesión/banda/canción, el guardado debe explicar por qué no puede comenzar."
);
assert.match(
  missingSaveContext.notices[0][0],
  /se perdió el contexto de banda o canción/
);


const ambiguousBlocksWrite = await runMaterialSaveScenario({
  blocks: [
    { block_type: "attachment", pendingKey: "pending-file" }
  ],
  pendingAttachments: {
    "pending-file": {
      kind: "file",
      file: { name: "audio-final.wav", type: "audio/wav" }
    }
  },
  throwBlocksError: "connection lost while awaiting RPC"
});
assert.equal(
  ambiguousBlocksWrite.calls.some(call =>
    call[0] === "removeStorage" || call[0] === "deleteAttachment" || call[0] === "deleteMaterial"
  ),
  false,
  "Si la respuesta del RPC se pierde, no deben borrarse adjuntos que el servidor pudo haber confirmado."
);
assert.match(
  ambiguousBlocksWrite.notices[0][0],
  /Conservé los adjuntos por seguridad/,
  "El estado ambiguo debe explicarse y pedir verificar el material antes de reintentar."
);
assert.equal(
  ambiguousBlocksWrite.calls.some(call => call[0] === "hideForm" || call[0] === "loadMaterials"),
  false,
  "No debe cerrarse el editor ni declarar éxito cuando no se sabe si el RPC confirmó los bloques."
);


const returnedAmbiguousBlocksWrite = await runMaterialSaveScenario({
  blocks: [
    { block_type: "attachment", pendingKey: "pending-file" }
  ],
  pendingAttachments: {
    "pending-file": {
      kind: "file",
      file: { name: "audio-red.wav", type: "audio/wav" }
    }
  },
  blocksError: "Failed to fetch"
});
assert.equal(
  returnedAmbiguousBlocksWrite.calls.some(call =>
    call[0] === "removeStorage" || call[0] === "deleteAttachment" || call[0] === "deleteMaterial"
  ),
  false,
  "Un error de transporte devuelto en el campo error tampoco debe disparar una limpieza destructiva ambigua."
);
assert.match(
  returnedAmbiguousBlocksWrite.notices[0][0],
  /Conservé los adjuntos por seguridad/,
  "Los errores de red devueltos como objeto deben dejar una indicación para verificar el material."
);
assert.equal(
  returnedAmbiguousBlocksWrite.calls.some(call => call[0] === "hideForm" || call[0] === "loadMaterials"),
  false
);


const partialLinkFailureRollback = await runMaterialSaveScenario({
  blocks: [
    { block_type: "attachment", pendingKey: "pending-file" },
    { block_type: "attachment", pendingKey: "pending-link" }
  ],
  pendingAttachments: {
    "pending-file": {
      kind: "file",
      file: { name: "primero.pdf", type: "application/pdf" }
    },
    "pending-link": {
      kind: "link",
      name: "Link roto",
      url: "https://example.com"
    }
  },
  attachmentResponses: [
    { data: { id: "first-file-attachment" }, error: null },
    { data: null, error: { message: "link record rejected" } }
  ]
});
assert.ok(partialLinkFailureRollback.calls.some(call => call[0] === "removeStorage"));
assert.deepEqual(
  partialLinkFailureRollback.calls.filter(call => call[0] === "deleteAttachment").map(call => call[1]),
  ["first-file-attachment"]
);
assert.ok(
  partialLinkFailureRollback.calls.some(call => call[0] === "deleteMaterial"),
  "Si falla el enlace después de subir un archivo, también deben limpiarse los pasos anteriores."
);
assert.equal(
  partialLinkFailureRollback.calls.some(call => call[0] === "replaceBlocks"),
  false,
  "No se debe persistir la secuencia si falló el registro de uno de sus recursos."
);


const failedOldFileCleanup = await runMaterialSaveScenario({
  existing: true,
  blocks: [{ block_type: "text", content: "Texto conservado" }],
  existingAttachments: [{
    id: "old-file-attachment",
    kind: "file",
    name: "archivo anterior.wav",
    storage_path: "band-1/existing-material/old-file.wav"
  }],
  removeStorageError: "storage temporarily unavailable"
});
assert.ok(
  failedOldFileCleanup.calls.some(call => call[0] === "removeStorage"),
  "La limpieza debe intentar quitar archivos viejos que ya no aparecen en los bloques."
);
assert.equal(
  failedOldFileCleanup.calls.some(
    call => call[0] === "deleteAttachment" && call[1] === "old-file-attachment"
  ),
  false,
  "Si falla la eliminación del objeto, debe conservarse su registro para reintentar y no perder la ruta."
);
assert.match(
  failedOldFileCleanup.notices.at(-1)[0],
  /se conservaron sus registros para reintentar la limpieza/,
  "El aviso final debe informar que la actualización se guardó pero la limpieza quedó pendiente."
);
assert.equal(
  failedOldFileCleanup.notices.at(-1)[1],
  "error"
);


// Cross-device updates require an actual subscription and a non-empty
// supabase_realtime publication (the latter is versioned in SQL).
const realtimeControllerSource = readFileSync(
  join(srcDir, "app-realtime.js"),
  "utf8"
);
const realtimeMigrationSource = readFileSync(
  join(root, "supabase/migrations/20261021224042_enable_realtime_for_bandabase.sql"),
  "utf8"
);
const instrumentUtilsSource = readFileSync(
  join(srcDir, "utils.js"),
  "utf8"
);
const instrumentViewSource = readFileSync(
  join(srcDir, "app-band.js"),
  "utf8"
);
const instrumentListSource = readFileSync(
  join(srcDir, "lists-view.js"),
  "utf8"
);
const materialsEditorRegressionSource = readFileSync(
  join(srcDir, "materials-editor.js"),
  "utf8"
);
const materialsFormattingRegressionSource = readFileSync(
  join(srcDir, "materials-formatting.js"),
  "utf8"
);
const materialsStylesRegressionSource = readFileSync(
  join(srcDir, "styles.css"),
  "utf8"
);
const bandabaseHtmlSource = readFileSync(indexPath, "utf8");

assert.match(
  bandabaseHtmlSource,
  /src\/app-realtime\.js/,
  "El controlador de actualizaciones en tiempo real debe cargarse en BandaBase."
);
assert.match(
  realtimeControllerSource,
  /\.on\(\s*"postgres_changes"[\s\S]*?schema:\s*"public"/,
  "BandaBase debe escuchar cambios de PostgreSQL en la publicación pública."
);
assert.match(
  realtimeControllerSource,
  /bandabaseStartRealtime\s*=\s*startBandabaseRealtime/,
  "El controlador debe ofrecer un punto de inicio para cada sesión."
);
for (const table of [
  "songs", "song_singers", "comments", "comment_blocks", "comment_attachments",
  "materials", "material_blocks", "material_attachments", "band_lists",
  "band_list_items", "band_list_managers", "proposals", "proposal_options",
  "proposal_votes", "profiles", "band_members"
]) {
  assert.match(
    realtimeMigrationSource,
    new RegExp("public\\." + table + "\\b"),
    "La publicación Realtime debe incluir la tabla " + table + "."
  );
}
assert.match(
  instrumentUtilsSource,
  /function getBandInstrumentIconHtml\(value\)/,
  "Los iconos de instrumentos deben dibujarse con SVG local, no depender de glifos del sistema."
);
assert.doesNotMatch(
  instrumentUtilsSource,
  /🥁/,
  "La opción batería no debe depender de un emoji que puede faltar en PCs antiguas."
);
assert.match(instrumentViewSource, /getBandInstrumentIconHtml\(option\.value\)/);
assert.match(instrumentListSource, /getBandInstrumentIconHtml\(option\.value\)/);
assert.match(
  instrumentListSource,
  /formatBandInstrumentsHtml\(selfItem\.participation_instruments\)\s*\|\|\s*"Sin función"\)\s*\+\s*'<\/div><\/div>'/,
  "El estado de participación debe conservar el marcado de su fila al renderizar instrumentos con SVG."
);
assert.match(
  materialsEditorRegressionSource,
  /beforeinput[\s\S]*?insertParagraph[\s\S]*?insertMaterialComposerLineBreak/,
  "Enter debe guardar saltos de línea explícitos y consistentes."
);
assert.match(
  materialsEditorRegressionSource,
  /createMaterialComposerSerializationRoot[\s\S]*?serializationRoot\.childNodes/,
  "El guardado debe normalizar las líneas del editor antes de separar texto y adjuntos."
);
assert.match(
  materialsStylesRegressionSource,
  /\.material-view\s*\{[\s\S]*?white-space:\s*pre-wrap/,
  "La vista guardada debe respetar saltos de línea como el editor."
);

// Exercise the actual DOM normalization, attachment splitter, and collector
// with a browser-like editable structure: text + audio chip + more text,
// followed by an empty line and a third line. This catches the regression where
// a saved audio jumps to the beginning or text rows collapse on save.
function makeMaterialEditorTestNode(nodeType, tagName = "", value = "", attributes = {}) {
  const node = {
    nodeType,
    tagName: nodeType === 1 ? String(tagName).toUpperCase() : undefined,
    nodeValue: nodeType === 3 ? String(value) : null,
    className: attributes.className || "",
    dataset: { ...(attributes.dataset || {}) },
    childNodes: [],
    appendChild(child) {
      this.childNodes.push(child);
      return child;
    },
    get lastChild() {
      return this.childNodes.length
        ? this.childNodes[this.childNodes.length - 1]
        : null;
    },
    cloneNode(deep = false) {
      const clone = makeMaterialEditorTestNode(
        this.nodeType,
        this.tagName || "",
        this.nodeValue || "",
        { className: this.className, dataset: this.dataset }
      );
      if (deep) {
        this.childNodes.forEach(child => clone.appendChild(child.cloneNode(true)));
      }
      return clone;
    },
    querySelector(selector) {
      const matches = candidate => {
        if (candidate.nodeType !== 1) return false;
        if (
          selector === "div, p" &&
          ["DIV", "P"].includes(candidate.tagName)
        ) return true;
        if (
          selector === ".material-inline-attachment" &&
          candidate.classList.contains("material-inline-attachment")
        ) return true;
        return false;
      };
      const visit = parent => {
        for (const child of parent.childNodes) {
          if (matches(child) || visit(child)) return true;
        }
        return false;
      };
      return visit(this) ? {} : null;
    }
  };
  node.classList = {
    contains(className) {
      return String(node.className || "").split(/\\s+/).includes(className);
    }
  };
  return node;
}

const testTextNode = value => makeMaterialEditorTestNode(3, "", value);
const testElement = (tag, children = [], attributes = {}) => {
  const node = makeMaterialEditorTestNode(1, tag, "", attributes);
  children.forEach(child => node.appendChild(child));
  return node;
};
const midAudioNode = testElement("span", [], {
  className: "material-inline-attachment",
  dataset: { attachmentId: "audio-in-the-middle" }
});
const materialEditorFixture = testElement("div", [
  testElement("div", [
    testTextNode("Antes "),
    midAudioNode,
    testTextNode(" después")
  ]),
  testElement("div", [testElement("br")]),
  testElement("div", [testTextNode("Tercera línea")]),
  testTextNode(" Final suelto")
]);
const normalizerStart = materialsEditorRegressionSource.indexOf(
  "function createMaterialComposerSerializationRoot(editor) {"
);
const collectorStart = materialsEditorRegressionSource.indexOf(
  "function collectMaterialComposerBlocks() {",
  normalizerStart
);
const collectorEnd = materialsEditorRegressionSource.indexOf(
  "\n\nfunction collectMaterialLegacyText(",
  collectorStart
);
const attachmentSplitterStart = materialsFormattingRegressionSource.indexOf(
  "function splitMaterialComposerNodeByAttachments(node) {"
);
const attachmentSplitterEnd = materialsFormattingRegressionSource.indexOf(
  "\n\nfunction calculateMaterialForcedCaretPadding(",
  attachmentSplitterStart
);
assert.ok(normalizerStart >= 0 && collectorStart > normalizerStart && collectorEnd > collectorStart);
assert.ok(attachmentSplitterStart >= 0 && attachmentSplitterEnd > attachmentSplitterStart);
const materialDomTestContext = {
  Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
  document: {
    getElementById(id) {
      return id === "materialComposerEditor" ? materialEditorFixture : null;
    },
    createElement(tag) {
      return testElement(tag);
    },
    createTextNode(value) {
      return testTextNode(value);
    }
  },
  serializeMaterialRichTextChildren(nodes) {
    function textOf(node) {
      if (node.nodeType === 3) return node.nodeValue || "";
      if (node.nodeType !== 1) return "";
      if (node.tagName === "BR") return "\n";
      if (node.classList.contains("material-inline-attachment")) return "";
      return node.childNodes.map(textOf).join("");
    }
    return nodes.map(textOf).join("");
  },
  makeMaterialStoredText(value) {
    return value;
  }
};
const normalizerSource = materialsEditorRegressionSource.slice(
  normalizerStart,
  collectorStart
);
const collectorSource = materialsEditorRegressionSource.slice(
  collectorStart,
  collectorEnd
);
const attachmentSplitterSource = materialsFormattingRegressionSource.slice(
  attachmentSplitterStart,
  attachmentSplitterEnd
);
vm.runInNewContext(
  normalizerSource + "\n" +
  attachmentSplitterSource + "\n" +
  collectorSource + "\n" +
  "globalThis.__testCollectMaterialBlocks = collectMaterialComposerBlocks;",
  materialDomTestContext,
  { filename: "materials-editor-serialization-regression.test.js" }
);
const serializedEditorBlocks = materialDomTestContext.__testCollectMaterialBlocks();
assert.deepEqual(
  JSON.parse(JSON.stringify(serializedEditorBlocks)),
  [
    { block_type: "text", content: "Antes " },
    {
      block_type: "attachment",
      attachment_id: "audio-in-the-middle",
      pendingKey: null
    },
    { block_type: "text", content: " después\n\nTercera línea\n Final suelto" }
  ],
  "El audio debe permanecer entre sus textos y deben conservarse los renglones vacíos al guardar."
);

// Rich clipboard paste must route HTML through the Materials allowlist,
// preserving supported formatting while refusing active content and embeds.
const richClipboardSource = readFileSync(join(srcDir, "materials-formatting.js"), "utf8");
const comparisonSource = readFileSync(join(srcDir, "songs-comparison.js"), "utf8");
const materialsDataSource = readFileSync(join(srcDir, "materials-data.js"), "utf8");
const groupedAudioSource = readFileSync(join(srcDir, "materials-view.js"), "utf8");

assert.match(
  materialEditorSource,
  /clipboardData[\s\S]*?getData\("text\/html"\)[\s\S]*?getData\("text\/plain"\)[\s\S]*?createMaterialClipboardFragment/,
  "Pegar en Materiales debe preferir el HTML enriquecido y conservar el texto plano como respaldo."
);
assert.match(
  richClipboardSource,
  /function createMaterialClipboardFragment\([\s\S]*?SCRIPT.*?STYLE.*?IFRAME[\s\S]*?appendSanitizedMaterialNode\(/,
  "El HTML pegado debe pasar por el sanitizador, conservar el formato permitido y descartar contenido activo."
);
assert.match(
  richClipboardSource,
  /material-notation-symbol|createMaterialNotationElement/,
  "El formato pegado debe conservar figuras musicales dibujadas como SVG propio."
);
assert.match(
  richClipboardSource,
  /material-audio-marker|formatMaterialAudioMarkerLabel/,
  "El formato pegado debe conservar los marcadores temporales de audio."
);
assert.match(
  comparisonSource,
  /function renderOriginalComparisonMaterialView\([\s\S]*?blocks\.map\(renderMaterialViewBlock\)[\s\S]*?bindMaterialViewEvents\(container\)/,
  "La comparación con original debe usar el mismo renderizador de bloques y controles que Materiales normales."
);
assert.match(
  comparisonSource,
  /openMaterialEditor\(\s*currentOriginalComparisonMaterial\s*,\s*COMPARISON_MATERIAL_TYPE\s*\)/,
  "Las diferencias con la original deben abrir el editor enriquecido compartido."
);
assert.match(
  materialsDataSource,
  /type:\s*type\s*\|\|\s*"Texto"/,
  "La creación de materiales debe conservar el tipo explícito, especialmente Comparación con original."
);
assert.match(
  materialSaveSource,
  /isComparisonMaterialDraft[\s\S]*?type:\s*COMPARISON_MATERIAL_TYPE[\s\S]*?loadOriginalComparisonMaterial\(\)/,
  "Las diferencias creadas desde el editor compartido deben guardarse y recargarse como comparación."
);
assert.match(
  groupedAudioSource,
  /addEventListener\("contextmenu"[\s\S]*?materialAudioGroupSelectedIds\.has[\s\S]*?toggleMaterialAudioGroupPlayback/,
  "Clic derecho debe permitir seleccionar pistas para reproducción en grupo."
);
assert.match(
  groupedAudioSource,
  /async function toggleMaterialAudioGroupPlayback[\s\S]*?ensureAudioUrl\(\{\s*preload:\s*"auto"\s*\}\)[\s\S]*?waitForMaterialAudioMetadata[\s\S]*?seekMaterialAudioPlayerToTime[\s\S]*?waitForMaterialAudioCanPlay[\s\S]*?buffered\.some\(ready => !ready\)[\s\S]*?players\.forEach\(player => \{\s*player\.preload = "metadata";\s*\}\);[\s\S]*?players\.map\(player => player\.play\(\)\)/,
  "La reproducción de grupo debe precargar cada pista, alinearla, esperar datos en el playhead y lanzarlas juntas."
);
assert.match(
  groupedAudioSource,
  /seekInput\.addEventListener\("input"[\s\S]*?seekPreviewSeconds\s*=[\s\S]*?seekInput\.addEventListener\("change"[\s\S]*?player\.currentTime\s*=/,
  "Mover el control de búsqueda debe previsualizar la posición y solicitar un único salto al soltarlo."
);
assert.match(
  groupedAudioSource,
  /if \(allPlaying\)[\s\S]*?player\.preload = "metadata"/,
  "Al pausar el grupo debe dejar de solicitar precarga automática."
);
assert.match(
  groupedAudioSource,
  /players\.forEach\(player => \{\s*if \(!player\.paused && !player\.ended\) player\.pause\(\);\s*\}\);[\s\S]*?controls\.map\(control =>[\s\S]*?control\.ensureAudioUrl\(\{\s*preload:\s*"auto"\s*\}\)/,
  "Una pista que ya sonaba debe pausarse mientras se preparan las demás para que el grupo comience alineado."
);
assert.match(
  metronomeSource,
  /function syncMetronomeWithAudio\(preferredPlayer = null, forceRestart = false\)[\s\S]*?if \(forceRestart \|\| metronomeSyncAudioPlayer !== player \|\| !metronomeRunning\)/,
  "El metrónomo debe poder reiniciarse sobre el playhead alineado después de iniciar o detener un grupo."
);
assert.match(
  groupedAudioSource,
  /bandabaseSyncMetronomeWithAudio\(null, true\)/,
  "Al terminar la transición de un grupo de pistas, hay que recalibrar la referencia activa del metrónomo."
);
assert.match(
  groupedAudioSource,
  /function getAllCurrentMaterialAttachments\([\s\S]*?currentOriginalComparisonMaterial/,
  "La selección de pistas debe reconocer audios de Materiales normales y de la comparación."
);
assert.match(
  metronomeSource,
  /function getMetronomeSyncCalibrationStorageKey\(\)[\s\S]*?currentSong\?\.id[\s\S]*?encodeURIComponent\(songId\)/,
  "El ajuste manual del metrónomo debe almacenarse por canción, no por adjunto."
);
assert.match(
  metronomeSource,
  /getLegacyMetronomeSyncCalibrationStorageKey[\s\S]*?getAllCurrentMaterialAttachments\(\)[\s\S]*?saveMetronomeSyncCalibration\(config, audioZeroTime\)/,
  "La primera lectura debe poder migrar la calibración antigua de cualquier pista a la clave compartida de la canción."
);
assert.match(
  metronomeSource,
  /function getPlayingMaterialAudioPlayers\(\)[\s\S]*?\[data-material-inline-audio\] audio\[data-material-audio\]/,
  "El metrónomo sincronizado debe encontrar reproductores visibles tanto en Materiales como en la comparación."
);

// Verify that the normal material creation helper respects an explicit type
// instead of silently converting a new comparison to the ordinary 'Texto'.
const { createMaterial: createMaterialForTypeTest } = loadPureFunctions(
  "src/materials-data.js",
  ["createMaterial"]
);
const materialInsertCalls = [];
const materialTypeTestClient = {
  from(table) {
    assert.equal(table, "materials");
    return {
      insert(payload) {
        materialInsertCalls.push(payload);
        return {
          select() {
            return {
              single() {
                return Promise.resolve({ data: payload, error: null });
              }
            };
          }
        };
      }
    };
  }
};
await createMaterialForTypeTest(materialTypeTestClient, {
  band_id: "band-test",
  song_id: "song-test",
  type: "Comparación",
  name: "Diferencias con la original",
  content: "Contenido de prueba",
  created_by: "user-test"
});
assert.equal(materialInsertCalls.at(-1).type, "Comparación");
await createMaterialForTypeTest(materialTypeTestClient, {
  band_id: "band-test",
  song_id: "song-test",
  name: "Material normal",
  content: "Contenido de prueba",
  created_by: "user-test"
});
assert.equal(materialInsertCalls.at(-1).type, "Texto");



const materialAudioCacheSource = readFileSync(
  join(srcDir, "material-audio-cache.js"),
  "utf8"
);
const materialAudioCacheHtml = readFileSync(indexPath, "utf8");
assertScriptBefore(
  materialAudioCacheHtml,
  "src/material-audio-cache.js",
  "src/materials-view.js"
);
assert.match(
  materialAudioCacheSource,
  /response\.status !== 200/,
  "La preparación debe rechazar respuestas parciales HTTP y conservar solo archivos completos."
);
assert.match(
  materialAudioCacheSource,
  /loadedBytes !== totalBytes/,
  "La preparación debe comparar los bytes descargados con Content-Length cuando está disponible."
);
assert.match(
  materialAudioCacheSource,
  /metadataHandle\.createWritable/,
  "El registro de finalización debe escribirse después de cerrar el archivo de audio."
);
assert.match(
  materialsViewSource,
  /getMaterialAudioPreparedUrl\(attachment\)[\s\S]*?player\.src = preparedUrl/,
  "El reproductor normal de Materiales debe usar la copia local preparada."
);
assert.match(
  materialsViewSource,
  /async function ensureMaterialAudioSourceForMarker[\s\S]*?getMaterialAudioPreparedUrl\(attachment\)/,
  "Los marcadores deben resolver primero la copia local preparada."
);
assert.match(
  materialsViewSource,
  /prepareMaterialAudioAttachment\(attachment, progress =>/,
  "El control de preparación debe descargar el audio completo e informar el progreso."
);


const storageQuotaSource = readFileSync(
  join(srcDir, "storage-quota.js"),
  "utf8"
);
const materialsSaveSource = readFileSync(
  join(srcDir, "materials-save.js"),
  "utf8"
);
const commentsSaveSource = readFileSync(
  join(srcDir, "comments-save.js"),
  "utf8"
);
const proposalsContentSourceForQuota = readFileSync(
  join(srcDir, "proposals-content.js"),
  "utf8"
);

assert.match(storageQuotaSource, /rpc\(\s*"get_storage_quota_status"/);
assert.match(storageQuotaSource, /async function assertStorageQuotaCanUpload/);

for (const [name, source] of [
  ["Materiales", materialsSaveSource],
  ["Comentarios", commentsSaveSource],
  ["Propuestas", proposalsContentSourceForQuota]
]) {
  assert.match(
    source,
    /assertStorageQuotaCanUpload\(file\.size\)/,
    name + " debe consultar la cuota antes de subir cada archivo."
  );
  assert.match(
    source,
    /bandabase_upload_size:\s*String\(file\.size\)/,
    name + " debe pasar el tamaño esperado para el chequeo previo."
  );
}

const storageQuotaSql = readFileSync(
  join(root, "supabase/migrations/20261112204157_enforce_storage_quota.sql"),
  "utf8"
);
assert.match(storageQuotaSql, /AS RESTRICTIVE[\s\S]*FOR INSERT/);
assert.match(storageQuotaSql, /AS RESTRICTIVE[\s\S]*FOR UPDATE/);
assert.match(storageQuotaSql, /pg_advisory_xact_lock/);
assert.match(storageQuotaSql, /metadata ->> 'size'/);
assert.match(storageQuotaSql, /bandabase_upload_size/);
assert.match(storageQuotaSql, /700000000/);
assertScriptBefore(
  readFileSync(indexPath, "utf8"),
  "src/app-state.js",
  "src/storage-quota.js"
);


// Song catalogue search, intensity metadata, fractional BPM RPC and isolated audio gain.
const catalogFiltersSource = readFileSync(
  join(srcDir, "songs-filters.js"),
  "utf8"
);
const catalogFormsSource = readFileSync(
  join(srcDir, "songs-forms.js"),
  "utf8"
);
const catalogViewSource = readFileSync(
  join(srcDir, "songs-view.js"),
  "utf8"
);
const catalogDataSource = readFileSync(
  join(srcDir, "songs-data.js"),
  "utf8"
);
const catalogControllerSource = readFileSync(
  join(srcDir, "songs-controller.js"),
  "utf8"
);
const catalogDetailSource = readFileSync(
  join(srcDir, "songs-detail.js"),
  "utf8"
);
const catalogMaterialsAudioSource = readFileSync(
  join(srcDir, "materials-view.js"),
  "utf8"
);
const catalogMarkup = readFileSync(indexPath, "utf8");
const catalogCss = readFileSync(join(srcDir, "styles.css"), "utf8");
const catalogBpmIntensityMigration = readFileSync(
  join(root, "supabase/migrations/20261228233424_add_song_intensity_and_fix_fractional_bpm.sql"),
  "utf8"
);

assert.match(catalogMarkup, /id="songSearchInput"/);
assert.match(catalogMarkup, /id="createSongCard"\s+class="form-card hidden"/);
assert.match(catalogControllerSource, /document\.getElementById\("songSearchInput"\)[\s\S]*?addEventListener\([\s\S]*?"input"[\s\S]*?renderSongs/);
assert.match(catalogControllerSource, /hideCreateSong\(\);/);
assert.match(catalogCss, /\.filters\s*\{[^}]*position:\s*sticky/s);
assert.match(catalogFiltersSource, /searchableText[\s\S]*normalizeSearchText\(searchableText\)[\s\S]*searchTokens\.every/);
assert.match(catalogViewSource, /song-card-intensity-number/);
assert.match(catalogFormsSource, /fieldIds\.intensity/);
assert.match(catalogDataSource, /intensity/);
assert.match(catalogControllerSource, /intensity,/);
assert.match(
  catalogControllerSource,
  /sortSongsByGenreIntensityAndColor\(getFilteredSongs\(\)\)/,
  "El catálogo debe ordenar por género, intensidad y color después de aplicar los filtros."
);
assert.match(catalogDetailSource, /detailIntensity[\s\S]*song\.intensity/);

const catalogFractionalRpcStart = catalogBpmIntensityMigration.indexOf(
  "CREATE OR REPLACE FUNCTION public.save_song_with_singers"
);
assert.ok(catalogFractionalRpcStart >= 0, "The new migration must replace the song+singer RPC.");
const catalogFractionalRpcSource = catalogBpmIntensityMigration.slice(catalogFractionalRpcStart);
assert.match(catalogFractionalRpcSource, /bpm\s*=\s*nullif\(p_song_data->>'bpm', ''\)::numeric\(5,2\)/);
assert.match(catalogFractionalRpcSource, /original_bpm\s*=\s*nullif\(p_song_data->>'original_bpm', ''\)::numeric\(5,2\)/);
assert.doesNotMatch(catalogFractionalRpcSource, /(?:bpm|original_bpm)\s*=\s*nullif\([^\n]+::integer/);
assert.match(catalogBpmIntensityMigration, /ADD COLUMN intensity smallint/);
assert.match(catalogBpmIntensityMigration, /intensity BETWEEN 1 AND 5/);
assert.match(catalogBpmIntensityMigration, /GRANT SELECT \(intensity\), INSERT \(intensity\), UPDATE \(intensity\)/);

assert.match(catalogMaterialsAudioSource, /data-material-audio-volume/);
assert.match(catalogMaterialsAudioSource, /player\.volume\s*=\s*initialVolume\s*\/\s*100/);
assert.match(catalogMaterialsAudioSource, /player\.volume\s*=\s*percentage\s*\/\s*100/);
assert.match(catalogMaterialsAudioSource, /saveMaterialAudioVolume\(attachmentId, percentage\)/);
assert.match(catalogMaterialsAudioSource, /MATERIAL_AUDIO_VOLUME_STORAGE_PREFIX/);
assert.match(catalogMaterialsAudioSource, /currentUser\?\.id/);

// Exercise the search predicate with accent folding across supported catalogue fields.
const catalogFilterContext = {
  normalizeSongGenres(value) {
    return Array.isArray(value) ? value : value ? [value] : [];
  }
};
vm.runInNewContext(
  catalogFiltersSource + "\nglobalThis.__testFilterSongs = filterSongs;\nglobalThis.__testSortSongsByGenreIntensityAndColor = sortSongsByGenreIntensityAndColor;",
  catalogFilterContext
);
const normalizeCatalogSearchText = value => String(value ?? "")
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLocaleLowerCase("es");
const catalogSearchFixture = {
  id: "song-search-fixture",
  name: "En tu presencia",
  artist: "Miel San Marcos",
  genre: ["Worship"],
  bpm: 71.03,
  meter: "6/8",
  intensity: 4,
  color: "#123456",
  status: "Lista",
  active_status: "Activa"
};
const getCatalogFixtureSingers = () => [{ singer: "Nóra", song_key: "F" }];
for (const term of ["presencia", "miel", "worship", "nora", "71.03", "6/8", "4", "miel presencia"]) {
  const catalogFilteredResults = catalogFilterContext.__testFilterSongs(
    [catalogSearchFixture],
    {
      search: term,
      color: [],
      genre: [],
      artist: [],
      singer: [],
      listStatus: "",
      activeStatus: ""
    },
    getCatalogFixtureSingers,
    normalizeCatalogSearchText
  );
  assert.equal(catalogFilteredResults.length, 1, "Song search should find " + term);
}
assert.equal(
  catalogFilterContext.__testFilterSongs(
    [catalogSearchFixture],
    {
      search: "no existe",
      color: [],
      genre: [],
      artist: [],
      singer: [],
      listStatus: "",
      activeStatus: ""
    },
    getCatalogFixtureSingers,
    normalizeCatalogSearchText
  ).length,
  0,
  "Song search should exclude items that do not match."
);


// Song catalogue ordering uses the complete priority chain:
// genre -> intensity (1..5, unassigned last) -> color -> title.
const catalogGenreSortFixture = [
  { name: "Bolero", genre: "Boleros", intensity: 4, color: "#E74C3C" },
  { name: "Balada B", genre: "Baladas", intensity: 2, color: "#3498DB" },
  { name: "Worship", genre: "Worship", intensity: 1, color: "#E74C3C" },
  { name: "Pop intensidad 3 azul", genre: "Pop Rock", intensity: 3, color: "#3498DB" },
  { name: "Gospel", genre: " gospel / soul / funk ", intensity: 2, color: "#E74C3C" },
  { name: "Reggaeton", genre: "Reggaeton", intensity: 1, color: "#E74C3C" },
  { name: "Coritos menores", genre: "Coritos Menores", intensity: 5, color: "#E74C3C" },
  { name: "Coritos mayores", genre: "Coritos Mayores", intensity: 2, color: "#E74C3C" },
  { name: "Himno", genre: "Himnos", intensity: 1, color: "#E74C3C" },
  { name: "Balada A", genre: "Baladas", intensity: 2, color: "#3498db" },
  { name: "Pop intensidad 3 verde", genre: "Pop Rock", intensity: 3, color: "#2ECC71" },
  { name: "Pop intensidad 1 rojo", genre: "Pop Rock", intensity: 1, color: "#E74C3C" },
  { name: "Pop intensidad 1 verde B", genre: "Pop Rock", intensity: 1, color: "#2ECC71" },
  { name: "Pop intensidad 1 verde A", genre: "Pop Rock", intensity: 1, color: "#2ecc71" },
  { name: "Pop intensidad 1 sin color", genre: "Pop Rock", intensity: 1, color: null },
  { name: "Pop intensidad 3 rojo", genre: "Pop Rock", intensity: 3, color: "#E74C3C" },
  { name: "Pop sin intensidad", genre: "Pop Rock", intensity: null, color: "#3498DB" },
  { name: "Pop intensidad 4", genre: "Pop Rock", intensity: 4, color: "#8E44AD" },
  { name: "Pop intensidad 5", genre: "Pop Rock", intensity: 5, color: "#C445B5" },
  { name: "Pop multigénero", genre: ["Boleros", "POP ROCK"], intensity: 2, color: "#3498DB" },
  { name: "Rock alternativo", genre: "Rock alternativo", intensity: 3, color: "#2ECC71" },
  { name: "Sin género", genre: null, intensity: 1, color: "#2ECC71" }
];
const catalogGenreSortOriginal = catalogGenreSortFixture.map(song => song.name);
const catalogGenreSortedNames = Array.from(
  catalogFilterContext.__testSortSongsByGenreIntensityAndColor(catalogGenreSortFixture),
  song => song.name
);
assert.deepEqual(
  catalogGenreSortedNames,
  [
    "Pop intensidad 1 verde A",
    "Pop intensidad 1 verde B",
    "Pop intensidad 1 rojo",
    "Pop intensidad 1 sin color",
    "Pop multigénero",
    "Pop intensidad 3 verde",
    "Pop intensidad 3 azul",
    "Pop intensidad 3 rojo",
    "Pop intensidad 4",
    "Pop intensidad 5",
    "Pop sin intensidad",
    "Gospel",
    "Reggaeton",
    "Coritos menores",
    "Coritos mayores",
    "Balada A",
    "Balada B",
    "Worship",
    "Himno",
    "Bolero",
    "Rock alternativo",
    "Sin género"
  ],
  "El catálogo debe ordenar por género, luego intensidad 1-5 (vacía al final), después color y finalmente título."
);
assert.deepEqual(
  catalogGenreSortFixture.map(song => song.name),
  catalogGenreSortOriginal,
  "La ordenación no debe mutar la lista de canciones original."
);


// Per-list song performers are separate from the catalog's habitual singers.
const listSingerDataSource = readFileSync(join(srcDir, "lists-data.js"), "utf8");
const listSingerViewSource = readFileSync(join(srcDir, "lists-view.js"), "utf8");
const listSingerAuthSource = readFileSync(join(srcDir, "app-auth.js"), "utf8");
const listSingerRealtimeSource = readFileSync(join(srcDir, "app-realtime.js"), "utf8");

assert.match(listSingerDataSource, /from\("band_list_item_singers"\)[\s\S]*?\.in\("list_item_id", listItemIds\)/);
assert.match(listSingerDataSource, /replace_band_list_item_singers[\s\S]*?p_list_item_id:[\s\S]*?p_singer_user_ids:/);
assert.match(listSingerViewSource, /function formatBandListItemSingers\(item\)/);
assert.match(
  listSingerViewSource,
  /function renderBandListItemSingerEditor\(item, list\)[\s\S]*?if \(!isBandListEditor\(list\)\)/,
  "Solo el creador o administrador debe ver los controles de edición."
);
assert.match(listSingerViewSource, /data-save-list-song-performers/);
assert.match(listSingerViewSource, /Cantantes habituales:/);
assert.match(listSingerViewSource, /assigned\.filter\(singer => !singer\.band_person_id\)\.forEach\(singer => \{[\s\S]*?Integrante anterior/);
assert.match(listSingerAuthSource, /bandListItemSingersMap = \{\};/);
assert.match(listSingerRealtimeSource, /band_list_item_singers:\s*"lists"/);

const listSingerFormatterContext = {
  bandListItemSingersMap: {
    "item-1": [
      { singer_user_id: "u1", singer_name: "Ana" },
      { singer_user_id: "u2", singer_name: "<b>Juan</b>" }
    ],
    "item-2": []
  },
  escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
    })[character]);
  }
};
const listSingerHelperStart = listSingerViewSource.indexOf("function getBandListItemSingers(listItemId)");
const listSingerHelperEnd = listSingerViewSource.indexOf("\nfunction getListSongs(", listSingerHelperStart);
const listSingerFormatStart = listSingerViewSource.indexOf("function formatBandListItemSingers(item)");
const listSingerFormatEnd = listSingerViewSource.indexOf("\nfunction buildBandListItemSingerOptions(", listSingerFormatStart);
vm.runInNewContext(
  listSingerViewSource.slice(listSingerHelperStart, listSingerHelperEnd) +
  listSingerViewSource.slice(listSingerFormatStart, listSingerFormatEnd) +
  "\nglobalThis.__format = formatBandListItemSingers;",
  listSingerFormatterContext,
  { filename: "src/lists-view.js#singer-format-tests" }
);
assert.equal(listSingerFormatterContext.__format({ id: "item-1" }), "Ana, &lt;b&gt;Juan&lt;/b&gt;");
assert.equal(listSingerFormatterContext.__format({ id: "item-2" }), "Sin cantante registrado");


// The musical roster is independent from Auth users and preserves stable IDs.
const manualRosterDataSource = readFileSync(join(srcDir, "lists-data.js"), "utf8");
const manualRosterBandSource = readFileSync(join(srcDir, "app-band.js"), "utf8");
const manualRosterViewSource = readFileSync(join(srcDir, "lists-view.js"), "utf8");
const manualRosterStateSource = readFileSync(join(srcDir, "app-state.js"), "utf8");
const manualRosterRealtimeSource = readFileSync(join(srcDir, "app-realtime.js"), "utf8");
const manualRosterAuthSource = readFileSync(join(srcDir, "app-auth.js"), "utf8");
const manualRosterHtml = readFileSync(join(root, "index.html"), "utf8");

assert.match(manualRosterDataSource, /from\("band_people"\)/);
assert.match(manualRosterDataSource, /replace_band_list_item_performers[\s\S]*?p_band_person_ids:/);
assert.match(manualRosterBandSource, /async function loadBandPeople\(\)/);
assert.match(manualRosterBandSource, /createBandPerson\([\s\S]*?currentBand\.id[\s\S]*?name/);
assert.match(manualRosterBandSource, /linked_user_id/);
assert.match(manualRosterBandSource, /data-toggle-band-person/);
assert.match(manualRosterViewSource, /singer\.band_person_id/);
assert.match(manualRosterViewSource, /allBandPeople/);
assert.match(manualRosterViewSource, /replaceBandListItemPerformers/);
assert.match(manualRosterViewSource, /registro anterior/);
assert.match(manualRosterStateSource, /let allBandPeople = \[\];/);
assert.match(manualRosterRealtimeSource, /band_people:\s*"members"/);
assert.match(manualRosterAuthSource, /allBandPeople = \[\];/);
assert.match(manualRosterAuthSource, /"bandPeopleList"/);
assert.match(manualRosterHtml, /id="bandPeopleForm"/);
assert.match(manualRosterHtml, /Plantel musical para las Listas/);


// List history counts a song once per service/list, even when a medley repeats it.
const listHistorySource = readFileSync(join(srcDir, "lists-history.js"), "utf8");
const listHistoryContext = {
  currentBandLists: [
    { id: "service-1", title: "Culto 10hs - 13/12/2026", created_at: "2026-12-13T12:00:00Z" },
    { id: "service-2", title: "Culto 10hs - 20/12/2026", created_at: "2026-12-20T12:00:00Z" }
  ],
  allSongs: [
    { id: "song-medley", name: "Celebrad a Cristo, celebrad", genre: ["Gospel/Soul/Funk"] },
    { id: "song-other", name: "Otra canción", genre: ["Pop Rock"] }
  ],
  bandListItemsMap: {
    "service-1": [
      { id: "item-a", item_type: "song", song_id: "song-medley", position: 1 },
      { id: "item-b", item_type: "song", song_id: "song-medley", position: 2 },
      { id: "item-c", item_type: "song", song_id: "song-other", position: 3 }
    ],
    "service-2": [
      { id: "item-d", item_type: "song", song_id: "song-medley", position: 1 },
      { id: "item-e", item_type: "song", song_id: "song-archived", title: "Canción fuera del catálogo", position: 2 }
    ]
  },
  bandListItemSingersMap: {
    "item-a": [{ singer_name: "Santy" }],
    "item-b": [{ singer_name: "Santy" }],
    "item-c": [{ singer_name: "Evelyn" }],
    "item-d": [{ singer_name: "Evelyn" }],
    "item-e": [{ singer_name: "Noe" }]
  },
  getBandListItems: listId => listHistoryContext.bandListItemsMap[listId] || [],
  getBandListItemSingers: itemId => listHistoryContext.bandListItemSingersMap[itemId] || [],
  document: { addEventListener() {} },
  escapeHtml: value => String(value ?? "").replace(/[&<>"]/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"
  })[character])
};
vm.runInNewContext(
  listHistorySource + "\nglobalThis.__testBuildListHistory = buildBandListHistory;",
  listHistoryContext,
  { filename: "src/lists-history.js#tests" }
);
const listHistory = listHistoryContext.__testBuildListHistory();
const medleyHistory = listHistory.find(entry => entry.song.id === "song-medley");
assert.equal(medleyHistory.count, 2, "Una canción repetida dentro del mismo enganchado/culto debe contar una sola vez.");
assert.equal(medleyHistory.performances.length, 2);
assert.deepEqual(
  Array.from(medleyHistory.performances[1].singers),
  ["Santy"],
  "Los cantantes de las dos posiciones duplicadas deben quedar unidos en una sola actuación."
);
assert.equal(listHistory.some(entry => entry.song.name === "Canción fuera del catálogo"), true, "Las actuaciones deben seguir visibles aunque la canción ya no esté en el catálogo activo.");
assert.equal(
  listHistory.reduce((sum, entry) => sum + entry.count, 0),
  4,
  "El total debe contar interpretaciones únicas por canción y lista, conservando las que ya no aparecen en el catálogo."
);
const listHistoryMarkup = readFileSync(indexPath, "utf8");
assert.match(listHistoryMarkup, /id="showListHistoryTabBtn"/);
assert.match(listHistoryMarkup, /id="listsHistoryContent"/);
assert.match(listHistoryMarkup, /src\/lists-history\.js/);


const listsHistorySource = readFileSync(
  join(srcDir, "lists-history.js"),
  "utf8"
);
const historyElements = {
  listsHistoryContent: { innerHTML: "" },
  listHistorySummary: { innerHTML: "" },
  listHistoryInsights: { innerHTML: "" },
  listHistoryResultCount: { textContent: "" },
  listHistorySearch: { value: "" },
  listHistorySingerFilter: { value: "", innerHTML: "" },
  listHistoryGenreFilter: { value: "", innerHTML: "" }
};
const historyLists = [
  { id: "list-1", title: "Culto 10hs - 01/11/2026", created_at: "2026-11-01T12:00:00Z" },
  { id: "list-2", title: "Culto 10hs - 08/11/2026", created_at: "2026-11-08T12:00:00Z" }
];
const historyItems = {
  "list-1": [
    { id: "item-1", item_type: "song", song_id: "song-a", title: "Canción A", position: 0 },
    { id: "item-2", item_type: "song", song_id: "song-a", title: "Canción A", position: 5 },
    { id: "item-3", item_type: "song", song_id: "song-b", title: "Canción B", position: 1 }
  ],
  "list-2": [
    { id: "item-4", item_type: "song", song_id: "song-a", title: "Canción A", position: 0 }
  ]
};
const historySingers = {
  "item-1": [{ band_person_id: "person-santy", singer_name: "Santy" }],
  "item-2": [{ band_person_id: "person-santy", singer_name: "Santy" }],
  "item-3": [{ band_person_id: "person-evelyn", singer_name: "Evelyn" }],
  "item-4": [{ band_person_id: "person-evelyn", singer_name: "Evelyn" }]
};
const historyContext = {
  allSongs: [
    { id: "song-a", name: "Canción A", artist: "Artista A", genre: ["Pop Rock"] },
    { id: "song-b", name: "Canción B", artist: "Artista B", genre: ["Worship"] }
  ],
  currentBandLists: historyLists,
  getBandListItems: listId => historyItems[listId] || [],
  getBandListItemSingers: itemId => historySingers[itemId] || [],
  document: { getElementById: id => historyElements[id] || null, addEventListener() {} },
  escapeHtml: value => String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character])
};
vm.runInNewContext(
  listsHistorySource + "\nglobalThis.__testHistory = { buildBandListHistory, renderBandListHistory };",
  historyContext,
  { filename: "src/lists-history.js#tests" }
);
const historyResult = historyContext.__testHistory.buildBandListHistory();
assert.equal(historyResult.length, 2, "El historial debe distinguir las canciones por ID.");
assert.equal(
  historyResult.find(entry => entry.song.id === "song-a").count,
  2,
  "Una canción repetida dos veces dentro de una misma Lista debe contar una sola actuación en esa fecha."
);
assert.equal(
  historyResult.history.find(entry => entry.song.id === "song-a").singerCounts[0].count,
  1,
  "El mismo cantante repetido en dos posiciones de un enganchado debe contar una sola vez en esa fecha."
);
historyContext.__testHistory.renderBandListHistory();
assert.ok(historyElements.listHistorySummary.innerHTML.includes("3</strong><span>interpretaciones únicas"));
assert.ok(historyElements.listHistorySummary.innerHTML.includes("4</strong><span>posiciones de canciones"));
assert.ok(historyElements.listHistoryInsights.innerHTML.includes("Santy"));
assert.ok(historyElements.listHistoryInsights.innerHTML.includes("Evelyn"));
assert.ok(historyElements.listsHistoryContent.innerHTML.includes("Santy"));
assert.ok(historyElements.listsHistoryContent.innerHTML.includes("Evelyn"));
assert.ok(
  historyElements.listsHistoryContent.innerHTML.includes("Canción A") &&
    historyElements.listsHistoryContent.innerHTML.includes("Santy") &&
    historyElements.listsHistoryContent.innerHTML.includes("Evelyn"),
  "La tarjeta de canción debe desglosar cuántas veces la cantó cada persona."
);
const historyCss = readFileSync(join(srcDir, "styles.css"), "utf8");
assert.ok(
  historyCss.includes("#listsHistory") &&
    historyCss.includes("background: var(--bb-surface) !important"),
  "El historial debe respetar las superficies oscuras del tema BandaBase y no caer en fondos blancos."
);
