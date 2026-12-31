function getBandListHistoryDate(list) {
  const match = String(list?.title || "").match(/(\d{2})\/(\d{2})\/(\d{4})\s*$/);
  if (match) return new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]));
  const createdAt = Date.parse(list?.created_at || "");
  return Number.isFinite(createdAt) ? new Date(createdAt) : null;
}

function getBandListHistoryDateLabel(list) {
  const date = getBandListHistoryDate(list);
  return date
    ? date.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" })
    : "Fecha no disponible";
}

function buildBandListHistory() {
  const songsById = new Map((allSongs || []).map(song => [song.id, song]));
  const historyBySong = new Map();

  (currentBandLists || []).forEach(list => {
    const seenInList = new Map();
    getBandListItems(list.id)
      .filter(item => item.item_type === "song" && item.song_id)
      .sort((a, b) => Number(a.position || 0) - Number(b.position || 0))
      .forEach(item => {
        const song = songsById.get(item.song_id) || {
          id: item.song_id,
          name: item.title || "Canción",
          genre: []
        };

        let entry = historyBySong.get(item.song_id);
        if (!entry) {
          entry = { song, performances: [] };
          historyBySong.set(item.song_id, entry);
        }

        let performance = seenInList.get(item.song_id);
        if (!performance) {
          performance = {
            listId: list.id,
            listTitle: list.title || "Lista",
            date: getBandListHistoryDate(list),
            dateLabel: getBandListHistoryDateLabel(list),
            singers: new Set()
          };
          seenInList.set(item.song_id, performance);
          entry.performances.push(performance);
        }

        getBandListItemSingers(item.id).forEach(singer => {
          const name = String(singer.singer_name || "").trim();
          if (name) performance.singers.add(name);
        });
      });
  });

  return [...historyBySong.values()].map(entry => ({
    song: entry.song,
    performances: entry.performances.sort((a, b) => (b.date?.getTime() || 0) - (a.date?.getTime() || 0)),
    count: entry.performances.length,
    lastDate: entry.performances.reduce((latest, item) => !latest || (item.date?.getTime() || 0) > (latest.date?.getTime() || 0) ? item : latest, null)
  })).sort((a, b) => b.count - a.count || String(a.song.name || "").localeCompare(String(b.song.name || ""), "es"));
}

function renderBandListHistory() {
  const container = document.getElementById("listsHistoryContent");
  if (!container) return;

  const history = buildBandListHistory();
  const search = String(document.getElementById("listHistorySearch")?.value || "").trim().toLocaleLowerCase("es");
  const singerFilter = document.getElementById("listHistorySingerFilter")?.value || "";
  const genreFilter = document.getElementById("listHistoryGenreFilter")?.value || "";

  const singers = [...new Set(history.flatMap(entry => entry.performances.flatMap(item => [...item.singers])))].sort((a, b) => a.localeCompare(b, "es"));
  const genres = [...new Set(history.flatMap(entry => Array.isArray(entry.song.genre) ? entry.song.genre : entry.song.genre ? [entry.song.genre] : []))].sort((a, b) => a.localeCompare(b, "es"));

  const singerSelect = document.getElementById("listHistorySingerFilter");
  const genreSelect = document.getElementById("listHistoryGenreFilter");
  if (singerSelect) {
    const previous = singerSelect.value;
    singerSelect.innerHTML = '<option value="">Todos los cantantes</option>' + singers.map(name => '<option value="' + escapeHtml(name) + '">' + escapeHtml(name) + '</option>').join("");
    singerSelect.value = singers.includes(previous) ? previous : "";
  }
  if (genreSelect) {
    const previous = genreSelect.value;
    genreSelect.innerHTML = '<option value="">Todos los géneros</option>' + genres.map(name => '<option value="' + escapeHtml(name) + '">' + escapeHtml(name) + '</option>').join("");
    genreSelect.value = genres.includes(previous) ? previous : "";
  }

  const filtered = history.filter(entry => {
    const song = entry.song;
    const songGenres = Array.isArray(song.genre) ? song.genre : song.genre ? [song.genre] : [];
    const songSingers = entry.performances.flatMap(item => [...item.singers]);
    const haystack = [song.name, song.artist, ...songGenres, ...songSingers].join(" ").toLocaleLowerCase("es");
    return (!search || haystack.includes(search)) &&
      (!singerFilter || songSingers.includes(singerFilter)) &&
      (!genreFilter || songGenres.includes(genreFilter));
  });

  const totalPerformances = history.reduce((sum, entry) => sum + entry.count, 0);
  const uniqueDates = new Set((currentBandLists || []).map(list => list.id)).size;
  const summary = document.getElementById("listHistorySummary");
  if (summary) {
    summary.innerHTML = '<div class="list-history-stat"><strong>' + totalPerformances + '</strong><span>interpretaciones</span></div>' +
      '<div class="list-history-stat"><strong>' + history.length + '</strong><span>canciones</span></div>' +
      '<div class="list-history-stat"><strong>' + uniqueDates + '</strong><span>listas</span></div>';
  }

  container.innerHTML = filtered.length
    ? '<div class="list-history-grid">' + filtered.map(entry => {
        const song = entry.song;
        const genresText = Array.isArray(song.genre) ? song.genre.join(" · ") : (song.genre || "");
        const datesHtml = entry.performances.map(performance =>
          '<div class="list-history-date"><strong>' + escapeHtml(performance.dateLabel) + '</strong><span>' +
          escapeHtml(performance.listTitle) + '</span><small>' +
          escapeHtml([...performance.singers].join(", ") || "Sin cantante registrado") + '</small></div>'
        ).join("");
        return '<article class="list-history-card"><div class="list-history-card-top"><div><h3>' +
          escapeHtml(song.name || "Canción") + '</h3>' +
          (song.artist ? '<p>' + escapeHtml(song.artist) + '</p>' : "") +
          (genresText ? '<small>' + escapeHtml(genresText) + '</small>' : "") +
          '</div><span class="list-history-count">' + entry.count + ' ' + (entry.count === 1 ? 'vez' : 'veces') + '</span></div>' +
          '<details><summary>Ver fechas y cantantes (' + entry.count + ')</summary><div class="list-history-dates">' + datesHtml + '</div></details></article>';
      }).join("") + '</div>'
    : '<div class="empty-state">No hay interpretaciones que coincidan con esos filtros.</div>';
}

function showBandListsHistory(showHistory) {
  document.getElementById("listsBrowser")?.classList.toggle("hidden", showHistory);
  document.getElementById("listDetail")?.classList.add("hidden");
  document.getElementById("bandListForm")?.classList.add("hidden");
  document.getElementById("listsHistory")?.classList.toggle("hidden", !showHistory);
  document.getElementById("showListFormBtn")?.classList.toggle("hidden", showHistory);
  document.getElementById("showListsTabBtn")?.classList.toggle("active", !showHistory);
  document.getElementById("showListHistoryTabBtn")?.classList.toggle("active", showHistory);
  if (showHistory) renderBandListHistory();
}

function initializeBandListsHistoryUI() {
  const listsTab = document.getElementById("showListsTabBtn");
  const historyTab = document.getElementById("showListHistoryTabBtn");
  if (!listsTab || !historyTab || listsTab.dataset.initialized) return;

  listsTab.dataset.initialized = "true";
  listsTab.addEventListener("click", () => {
    listsTab.setAttribute("aria-selected", "true");
    historyTab.setAttribute("aria-selected", "false");
    showBandListsHistory(false);
  });
  historyTab.addEventListener("click", () => {
    listsTab.setAttribute("aria-selected", "false");
    historyTab.setAttribute("aria-selected", "true");
    showBandListsHistory(true);
  });

  ["listHistorySearch", "listHistorySingerFilter", "listHistoryGenreFilter"].forEach(id => {
    document.getElementById(id)?.addEventListener(
      id === "listHistorySearch" ? "input" : "change",
      renderBandListHistory
    );
  });
}

document.addEventListener("DOMContentLoaded", initializeBandListsHistoryUI);
