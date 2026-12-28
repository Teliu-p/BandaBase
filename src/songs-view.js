function renderSongCards(
  container,
  songs,
  getSongSingers,
  escapeHtml,
  formatDuration,
  onOpenSong,
  onManageSongLists
) {

  if (!songs.length) {

    container.innerHTML = `
      <div class="empty-state">
        No hay canciones que coincidan con los filtros.
      </div>
    `;

    return;
  }


  container.innerHTML =
    songs
      .map(song => {

        const singers =
          getSongSingers(song);

        const singersText =
          singers.length
            ? singers
                .map(item => {

                  const singer =
                    escapeHtml(
                      item.singer
                    );

                  const key =
                    item.song_key
                      ? ` (${escapeHtml(item.song_key)})`
                      : "";

                  return (
                    singer +
                    key
                  );

                })
                .join(", ")
            : "Sin cantante asignado";


        const meta = [
          formatDuration(
            song.duration
          ),
          song.meter || "—",
          song.bpm
            ? `${song.bpm} BPM`
            : "—"
        ].join(" · ");


        const borderStyle =
          song.color
            ? `border-left-color:${escapeHtml(song.color)} !important;`
            : "";


        const intensityValue = Number(song.intensity);
        const hasIntensity =
          song.intensity !== null &&
          song.intensity !== undefined &&
          Number.isInteger(intensityValue) &&
          intensityValue >= 1 &&
          intensityValue <= 5;
        const colorIntensityMarkup =
          song.color || hasIntensity
            ? `<span class="song-card-color-intensity" aria-label="Color e intensidad">
                ${song.color ? `<span class="song-card-color-dot" style="background:${escapeHtml(song.color)};" aria-hidden="true"></span>` : ""}
                ${hasIntensity ? `<span class="song-card-intensity-number" title="Intensidad ${intensityValue}">${intensityValue}</span>` : ""}
              </span>`
            : "";

        const inRepertoire =
          typeof getSongListCount === "function"
            ? getSongListCount(song.id) > 0
            : Boolean(song.in_repertoire);

        let statuses = `
          <label
            class="song-repertoire-toggle"
            title="Se activa automáticamente cuando la canción pertenece a una lista"
          >
            <input
              type="checkbox"
              class="song-repertoire-checkbox"
              ${inRepertoire ? "checked" : ""}
              disabled
            >
            <span>Repertorio</span>
          </label>
        `;

        if (
          typeof onManageSongLists === "function" &&
          (
            typeof canCurrentUserEditAnyBandList !== "function" ||
            canCurrentUserEditAnyBandList()
          )
        ) {
          statuses += `
            <button
              type="button"
              class="btn btn-subtle song-list-manage"
              data-song-lists="${escapeHtml(song.id)}"
            >
              Agregar a lista
            </button>
          `;
        }


        const readinessStatus =
          song.status === "Lista"
            ? '<span class="status active">Lista</span>'
            : '<span class="status pending">Pendiente</span>';

        statuses += readinessStatus;

        if (
          song.active_status ===
          "Activa"
        ) {

          statuses += `
            <span class="status active">
              Activa
            </span>
          `;

        } else {

          statuses += `
            <span class="status inactive">
              Inactiva
            </span>
          `;

        }


        return `
          <article
            class="song-card"
            style="${borderStyle}"
            data-song-id="${escapeHtml(song.id)}"
            data-context-delete="song"
            data-context-delete-id="${escapeHtml(song.id)}"
          >

            <div class="song-card-heading">
              <div class="song-title">
                ${escapeHtml(song.name)}
              </div>
              ${colorIntensityMarkup}
            </div>

            <div class="song-artist">
              ${escapeHtml(
                song.artist ||
                "Artista no especificado"
              )}
            </div>

            <div class="song-meta">
              ${meta}
            </div>

            <div class="song-genre">
              ${escapeHtml(
                formatSongGenres(song.genre) ||
                "Género no especificado"
              )}
            </div>

            <div class="song-singers">
              ${singersText}
            </div>

            <div class="song-statuses">
              ${statuses}
            </div>

          </article>
        `;

      })
      .join("");


  container
    .querySelectorAll(
      ".song-list-manage"
    )
    .forEach(button => {
      button.addEventListener(
        "click",
        function(event) {
          event.stopPropagation();
          void onManageSongLists(button.dataset.songLists);
        }
      );
    });



  container
    .querySelectorAll(
      ".song-card"
    )
    .forEach(card => {

      card.addEventListener(
        "click",
        function(event) {

          const id =
            card.dataset.songId;

          onOpenSong(id);

        }
      );

    });


}
