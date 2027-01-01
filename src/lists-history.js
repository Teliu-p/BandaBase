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

function getBandListHistoryGenres(song) {
  const values = Array.isArray(song?.genre) ? song.genre : song?.genre ? [song.genre] : [];
  return [...new Set(values.map(value => String(value || "").trim()).filter(Boolean))];
}

function buildBandListHistory() {
  const songsById = new Map((allSongs || []).map(song => [song.id, song]));
  const historyBySong = new Map();
  const listSummaries = [];

  (currentBandLists || []).forEach(list => {
    const seenInList = new Map();
    const items = getBandListItems(list.id)
      .filter(item => item.item_type === "song" && item.song_id)
      .sort((a, b) => Number(a.position || 0) - Number(b.position || 0));

    items.forEach(item => {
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
          singers: new Set(),
          singerRecords: new Map(),
          positions: []
        };
        seenInList.set(item.song_id, performance);
        entry.performances.push(performance);
      }

      performance.positions.push(Number(item.position || 0));
      getBandListItemSingers(item.id).forEach(singer => {
        const name = String(singer.singer_name || "").trim();
        if (!name) return;
        const key = singer.band_person_id || singer.singer_user_id || name.toLocaleLowerCase("es");
        if (!performance.singerRecords.has(key)) {
          performance.singerRecords.set(key, { name, personId: singer.band_person_id || null });
          performance.singers.add(name);
        }
      });
    });

    listSummaries.push({
      id: list.id,
      title: list.title || "Lista",
      date: getBandListHistoryDate(list),
      dateLabel: getBandListHistoryDateLabel(list),
      performances: seenInList.size,
      rawSongItems: items.length
    });
  });

  const history = [...historyBySong.values()].map(entry => {
    const performances = entry.performances.sort((a, b) =>
      (b.date?.getTime() || 0) - (a.date?.getTime() || 0)
    );
    const singerCounts = new Map();
    performances.forEach(performance => {
      performance.singerRecords.forEach(singer => {
        const key = singer.personId || singer.name.toLocaleLowerCase("es");
        const current = singerCounts.get(key) || { name: singer.name, count: 0 };
        current.count += 1;
        singerCounts.set(key, current);
      });
    });
    return {
      song: entry.song,
      performances,
      count: performances.length,
      singerCounts: [...singerCounts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "es")),
      lastDate: performances[0] || null
    };
  }).sort((a, b) =>
    b.count - a.count || String(a.song.name || "").localeCompare(String(b.song.name || ""), "es")
  );

  history.lists = listSummaries.sort((a, b) =>
    (a.date?.getTime() || 0) - (b.date?.getTime() || 0)
  );
  return history;
}

function renderBandListHistory() {
  const container = document.getElementById("listsHistoryContent");
  if (!container) return;

  const history = buildBandListHistory();
  const lists = history.lists || [];
  const search = String(document.getElementById("listHistorySearch")?.value || "").trim().toLocaleLowerCase("es");
  const singerFilter = document.getElementById("listHistorySingerFilter")?.value || "";
  const genreFilter = document.getElementById("listHistoryGenreFilter")?.value || "";

  const singerStats = new Map();
  const genreStats = new Map();
  const frequency = new Map();
  const timeline = lists.map(list => ({ ...list }));
  const totalPerformances = history.reduce((sum, entry) => sum + entry.count, 0);
  const totalSongPositions = lists.reduce((sum, list) => sum + list.rawSongItems, 0);

  history.forEach(entry => {
    frequency.set(entry.count, (frequency.get(entry.count) || 0) + 1);
    const genres = getBandListHistoryGenres(entry.song);
    entry.performances.forEach(performance => {
      performance.singerRecords.forEach(singer => {
        const key = singer.personId || singer.name.toLocaleLowerCase("es");
        const current = singerStats.get(key) || { name: singer.name, performances: 0, songs: new Set(), songCounts: new Map() };
        current.performances += 1;
        current.songs.add(entry.song.id);
        current.songCounts.set(entry.song.id, (current.songCounts.get(entry.song.id) || 0) + 1);
        singerStats.set(key, current);
      });
      genres.forEach(genre => {
        const current = genreStats.get(genre) || { genre, performances: 0, songs: new Set() };
        current.performances += 1;
        current.songs.add(entry.song.id);
        genreStats.set(genre, current);
      });
    });
  });

  const singers = [...singerStats.values()].sort((a, b) =>
    b.performances - a.performances || a.name.localeCompare(b.name, "es")
  );
  const genres = [...genreStats.values()].sort((a, b) =>
    b.performances - a.performances || a.genre.localeCompare(b.genre, "es")
  );
  const singerNames = singers.map(item => item.name);
  const genreNames = genres.map(item => item.genre);

  const singerSelect = document.getElementById("listHistorySingerFilter");
  const genreSelect = document.getElementById("listHistoryGenreFilter");
  if (singerSelect) {
    const previous = singerSelect.value;
    singerSelect.innerHTML = '<option value="">Todos los cantantes</option>' +
      singerNames.map(name => '<option value="' + escapeHtml(name) + '">' + escapeHtml(name) + '</option>').join("");
    singerSelect.value = singerNames.includes(previous) ? previous : "";
  }
  if (genreSelect) {
    const previous = genreSelect.value;
    genreSelect.innerHTML = '<option value="">Todos los géneros</option>' +
      genreNames.map(name => '<option value="' + escapeHtml(name) + '">' + escapeHtml(name) + '</option>').join("");
    genreSelect.value = genreNames.includes(previous) ? previous : "";
  }

  const filtered = history.filter(entry => {
    const song = entry.song;
    const songGenres = getBandListHistoryGenres(song);
    const songSingers = entry.performances.flatMap(item => [...item.singers]);
    const haystack = [song.name, song.artist, ...songGenres, ...songSingers].join(" ").toLocaleLowerCase("es");
    return (!search || haystack.includes(search)) &&
      (!singerFilter || songSingers.includes(singerFilter)) &&
      (!genreFilter || songGenres.includes(genreFilter));
  });

  const singerAssignments = [...singerStats.values()].reduce((sum, singer) => sum + singer.performances, 0);
  const summary = document.getElementById("listHistorySummary");
  if (summary) {
    summary.innerHTML =
      '<div class="list-history-stat"><strong>' + totalPerformances + '</strong><span>interpretaciones únicas</span></div>' +
      '<div class="list-history-stat"><strong>' + history.length + '</strong><span>canciones distintas</span></div>' +
      '<div class="list-history-stat"><strong>' + lists.length + '</strong><span>listas / fechas</span></div>' +
      '<div class="list-history-stat"><strong>' + singers.length + '</strong><span>cantantes registrados</span></div>' +
      '<div class="list-history-stat"><strong>' + totalSongPositions + '</strong><span>posiciones de canciones</span></div>';
  }

  const insights = document.getElementById("listHistoryInsights");
  if (insights) {
    const maxSinger = Math.max(1, ...singers.map(item => item.performances));
    const singerHtml = singers.length
      ? '<div class="list-history-singer-grid">' + singers.map(singer => {
          const songRows = [...singer.songCounts.entries()]
            .map(([songId, count]) => {
              const entry = history.find(item => item.song.id === songId);
              return entry ? { name: entry.song.name || "Canción", count } : null;
            })
            .filter(Boolean)
            .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "es"));
          return '<article class="list-history-insight-card">' +
            '<div class="list-history-insight-heading"><strong>' + escapeHtml(singer.name) + '</strong>' +
            '<span>' + singer.performances + ' interpretaciones · ' + singer.songs.size + ' canciones</span></div>' +
            '<div class="list-history-bar"><span style="width:' + (singer.performances / maxSinger * 100).toFixed(1) + '%"></span></div>' +
            '<details><summary>Ver sus canciones y cuántas veces las cantó</summary>' +
            '<div class="list-history-ranking">' + songRows.map(row =>
              '<div><span>' + escapeHtml(row.name) + '</span><strong>' + row.count + '</strong></div>'
            ).join("") + '</div></details></article>';
        }).join("") + '</div>'
      : '<p class="list-history-muted">Todavía no hay cantantes registrados en estas Listas.</p>';

    const maxGenre = Math.max(1, ...genres.map(item => item.performances));
    const genreHtml = genres.length
      ? '<div class="list-history-ranking">' + genres.map(item =>
          '<div class="list-history-genre-row"><span>' + escapeHtml(item.genre) + '<small>' + item.songs.size + ' canciones</small></span>' +
          '<div class="list-history-bar"><span style="width:' + (item.performances / maxGenre * 100).toFixed(1) + '%"></span></div>' +
          '<strong>' + item.performances + '</strong></div>'
        ).join("") + '</div><p class="list-history-muted">Los géneros pueden superponerse: una canción con varias etiquetas se cuenta en cada una.</p>'
      : '<p class="list-history-muted">No hay géneros cargados en las canciones de estas Listas.</p>';

    const frequencyHtml = [...frequency.entries()].sort((a, b) => a[0] - b[0]).map(([times, songs]) =>
      '<div class="list-history-frequency-item"><strong>' + songs + '</strong><span>' +
      (songs === 1 ? 'canción' : 'canciones') + ' · ' + times + ' ' + (times === 1 ? 'vez' : 'veces') + '</span></div>'
    ).join("");

    const timelineHtml = timeline.map(list =>
      '<div class="list-history-timeline-row"><div><strong>' + escapeHtml(list.dateLabel) + '</strong>' +
      '<span>' + escapeHtml(list.title) + '</span></div><strong>' + list.performances + '</strong></div>'
    ).join("");

    const topSongs = history.filter(item => item.count > 1).slice(0, 8);
    const topSongsHtml = topSongs.length
      ? '<div class="list-history-ranking">' + topSongs.map(item =>
          '<div><span>' + escapeHtml(item.song.name || "Canción") + '</span><strong>' + item.count + '</strong></div>'
        ).join("") + '</div>'
      : '<p class="list-history-muted">Todavía no hay canciones repetidas.</p>';

    insights.innerHTML =
      '<div class="list-history-insights-grid">' +
        '<section class="list-history-insight-section"><h3>Interpretaciones por cantante</h3>' + singerHtml + '</section>' +
        '<section class="list-history-insight-section"><h3>Frecuencia de las canciones</h3>' +
          '<div class="list-history-frequency">' + frequencyHtml + '</div>' +
          '<h4>Canciones más repetidas</h4>' + topSongsHtml + '</section>' +
        '<section class="list-history-insight-section"><h3>Géneros interpretados</h3>' + genreHtml + '</section>' +
        '<section class="list-history-insight-section"><h3>Actividad por fecha</h3>' +
          '<div class="list-history-timeline">' + timelineHtml + '</div></section>' +
      '</div>';
  }

  const resultLabel = document.getElementById("listHistoryResultCount");
  if (resultLabel) {
    resultLabel.textContent = filtered.length + (filtered.length === 1 ? " canción" : " canciones") +
      (filtered.length !== history.length ? " · filtradas de " + history.length : "");
  }

  container.innerHTML = filtered.length
    ? '<div class="list-history-grid">' + filtered.map(entry => {
        const song = entry.song;
        const genresText = getBandListHistoryGenres(song).join(" · ");
        const singerBreakdown = entry.singerCounts.length
          ? entry.singerCounts.map(item => '<span class="list-history-singer-chip">' +
              escapeHtml(item.name) + ' <strong>' + item.count + '</strong></span>').join("")
          : '<span class="list-history-muted">Sin cantante registrado</span>';
        const datesHtml = entry.performances.map(performance => {
          const names = [...performance.singers];
          return '<div class="list-history-date"><strong>' + escapeHtml(performance.dateLabel) + '</strong><span>' +
            escapeHtml(performance.listTitle) + '</span><small>' +
            escapeHtml(names.join(", ") || "Sin cantante registrado") + '</small></div>';
        }).join("");
        return '<article class="list-history-card"><div class="list-history-card-top"><div class="list-history-song-main"><h3>' +
          escapeHtml(song.name || "Canción") + '</h3>' +
          (song.artist ? '<p>' + escapeHtml(song.artist) + '</p>' : "") +
          (genresText ? '<small>' + escapeHtml(genresText) + '</small>' : "") +
          '</div><span class="list-history-count">' + entry.count + ' ' + (entry.count === 1 ? 'vez' : 'veces') + '</span></div>' +
          '<div class="list-history-song-singers"><span>Por cantante</span><div>' + singerBreakdown + '</div></div>' +
          '<details><summary>Ver fechas y cantantes (' + entry.count + ')</summary><div class="list-history-dates">' + datesHtml +
          '</div></details></article>';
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
