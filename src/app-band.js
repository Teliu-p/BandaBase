/* ============================================================
   BANDA ACTUAL
============================================================ */

async function loadCurrentBand() {

  const {
    data: membership,
    error: membershipError
  } =
    await supabaseClient
      .from("band_members")
      .select(
        "band_id, role, active, display_name, tags"
      )
      .eq(
        "user_id",
        currentUser.id
      )
      .eq(
        "active",
        true
      )
      .limit(1)
      .maybeSingle();

  if (membershipError) {
    throw membershipError;
  }

  if (!membership) {

    throw new Error(
      "Tu usuario no tiene acceso activo a BandaBase."
    );

  }

  const {
    data: band,
    error: bandError
  } =
    await supabaseClient
      .from("bands")
      .select("*")
      .eq(
        "id",
        membership.band_id
      )
      .single();

  if (bandError) {
    throw bandError;
  }

  currentBandRole =
    membership.role ||
    "member";

  currentBand = {
    ...band,
    membership
  };

  currentUserName.textContent =
    membership.display_name ||
    currentUser.email ||
    "Usuario";

}


/* ============================================================
   PERFIL
============================================================ */

async function loadCurrentProfile() {

  const {
    data: profile,
    error
  } =
    await supabaseClient
      .from("profiles")
      .select("*")
      .eq(
        "user_id",
        currentUser.id
      )
      .maybeSingle();

  if (error) {
    throw error;
  }

  currentProfile =
    profile || {};

  document.getElementById(
    "profileName"
  ).value =
    currentProfile.full_name || "";

  renderProfileInstrumentPicker(
    currentProfile.instruments
  );

  document.getElementById(
    "profileRole"
  ).value =
    currentProfile.role || "";

  updateProfileSummary();
  setProfileEditing(false);

  await loadMembers();

}


async function loadMembers() {

  const membersList =
    document.getElementById(
      "membersList"
    );

  membersList.innerHTML =
    "Cargando...";

  const {
    data: members,
    error: memberError
  } =
    await supabaseClient
      .from("band_members")
      .select(
        "user_id, role, active, display_name, tags"
      )
      .eq(
        "band_id",
        currentBand.id
      )
      .eq(
        "active",
        true
      );

  if (memberError) {
    throw memberError;
  }

  if (!members?.length) {
    allBandMembers = [];
    bandMemberProfilesMap = {};
    membersList.innerHTML =
      `<div class="member">
        No hay cuentas con acceso.
      </div>`;
    await loadBandPeople();
    return;
  }

  const userIds =
    members.map(
      member =>
        member.user_id
    );

  const {
    data: profiles,
    error: profileError
  } =
    await supabaseClient
      .from("profiles")
      .select(
        "user_id, full_name, instrument, instruments, role"
      )
      .in(
        "user_id",
        userIds
      );

  if (profileError) throw profileError;

  bandMemberProfilesMap =
    Object.fromEntries(
      (profiles || []).map(
        profile => [
          profile.user_id,
          profile
        ]
      )
    );

  allBandMembers =
    (members || []).map(
      member => ({
        ...member,
        profile:
          bandMemberProfilesMap[
            member.user_id
          ] || {}
      })
    );

  membersList.innerHTML =
    members
      .map(member => {

        const profile =
          bandMemberProfilesMap[
            member.user_id
          ] || {};

        const name =
          member.display_name ||
          profile.full_name ||
          "Sin nombre";

        const instrument =
          formatBandInstruments(profile.instruments) ||
          profile.instrument ||
          "Sin instrumento";

        const role =
          profile.role ||
          member.role ||
          "";

        return `
          <div class="member">

            <div>

              <div class="member-name">
                ${escapeHtml(name)}
              </div>

              <div class="member-info">
                ${escapeHtml(instrument)}
                ${role
                  ? " · " + escapeHtml(role)
                  : ""}
              </div>

            </div>

          </div>
        `;

      })
      .join("");

  await loadBandPeople();
}


async function loadBandPeople() {
  if (!currentBand?.id) {
    allBandPeople = [];
    renderBandPeople();
    return;
  }

  const { data, error } = await getBandPeopleByBandId(
    supabaseClient,
    currentBand.id
  );
  if (error) throw error;

  allBandPeople = data || [];
  renderBandPeople();
  refreshBandPeopleInListEditors();
}

function refreshBandPeopleInListEditors() {
  if (currentBandList?.id && typeof renderBandListDetailContent === "function") {
    currentBandList =
      currentBandLists.find(list => list.id === currentBandList.id) ||
      currentBandList;
    renderBandListDetailContent(
      currentBandList,
      getBandListItems(currentBandList.id)
    );
  }
  if (typeof renderBandLists === "function") renderBandLists();
}

function renderBandPeople() {
  const list = document.getElementById("bandPeopleList");
  const form = document.getElementById("bandPeopleForm");
  if (!list) return;

  const canManage = Boolean(window.bandabaseIsAdmin?.());
  form?.classList.toggle("hidden", !canManage);

  if (!allBandPeople.length) {
    list.innerHTML =
      '<div class="member-info">Todavía no agregaste nombres al plantel.</div>';
    return;
  }

  const linkedUserIds = new Set(
    allBandPeople.map(person => person.linked_user_id).filter(Boolean)
  );

  list.innerHTML = allBandPeople.map(person => {
    const linkedMember = (allBandMembers || []).find(
      member => member.user_id === person.linked_user_id
    );
    const linkedName = linkedMember
      ? linkedMember.display_name || linkedMember.profile?.full_name || "Cuenta vinculada"
      : person.linked_user_id
        ? "Cuenta vinculada (sin acceso activo)"
        : "";

    const accountOptions = (allBandMembers || [])
      .filter(member =>
        member.active &&
        (!linkedUserIds.has(member.user_id) || member.user_id === person.linked_user_id)
      )
      .map(member => {
        const name = member.display_name || member.profile?.full_name || "Sin nombre";
        return '<option value="' + escapeHtml(member.user_id) + '">' +
          escapeHtml(name) + '</option>';
      })
      .join("");

    const management = canManage
      ? '<input class="band-person-name-input" type="text" maxlength="100" required data-band-person-name="' +
        escapeHtml(person.id) + '" value="' + escapeHtml(person.display_name) + '"' +
        (!person.active ? " disabled" : "") + '>' +
        '<div class="band-person-actions">' +
          (person.active
            ? '<button type="button" class="btn btn-subtle" data-save-band-person="' +
              escapeHtml(person.id) + '">Guardar nombre</button>'
            : "") +
          '<button type="button" class="btn btn-subtle" data-toggle-band-person="' +
            escapeHtml(person.id) + '">' +
            (person.active ? "Desactivar" : "Reactivar") + '</button>' +
        '</div>'
      : '<div class="member-name">' + escapeHtml(person.display_name) + '</div>';

    const linking = canManage && person.active
      ? '<details class="band-person-link">' +
        '<summary>' +
          (person.linked_user_id
            ? "Cuenta vinculada: " + escapeHtml(linkedName)
            : "Vincular cuenta de BandaBase (opcional)") +
        '</summary>' +
        '<div class="band-person-link-controls">' +
          (person.linked_user_id
            ? '<button type="button" class="btn btn-subtle" data-unlink-band-person="' +
              escapeHtml(person.id) + '">Desvincular cuenta</button>'
            : '<select data-band-person-link-choice="' + escapeHtml(person.id) + '">' +
                '<option value="">Elegir una cuenta activa…</option>' +
                accountOptions +
              '</select>' +
              '<button type="button" class="btn btn-subtle" data-link-band-person="' +
                escapeHtml(person.id) + '">Vincular</button>') +
        '</div>' +
      '</details>'
      : (person.linked_user_id
        ? '<div class="band-person-account">' + escapeHtml(linkedName) + '</div>'
        : '<div class="band-person-account">Sin cuenta de BandaBase</div>');

    return '<div class="band-person-row' + (person.active ? "" : " is-inactive") +
      '" data-band-person-row="' + escapeHtml(person.id) + '">' +
      '<div class="band-person-main">' +
        management +
        (person.active
          ? (canManage ? "" : '<div class="band-person-status">Activo</div>')
          : '<div class="band-person-status">Inactivo; se conserva en el historial</div>') +
        (!canManage && linkedName
          ? '<div class="band-person-account">' + escapeHtml(linkedName) + '</div>'
          : "") +
      '</div>' +
      linking +
    '</div>';
  }).join("");
}

function bindBandPeopleEvents() {
  const form = document.getElementById("bandPeopleForm");
  const list = document.getElementById("bandPeopleList");

  if (form && !form.dataset.bound) {
    form.dataset.bound = "true";
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (!currentBand?.id || !window.bandabaseIsAdmin?.()) return;

      const input = document.getElementById("bandPersonName");
      const name = input?.value.trim();
      if (!name) {
        showNotice("Escribí un nombre para agregar al plantel.", "error");
        return;
      }

      const submit = form.querySelector('button[type="submit"]');
      if (submit) submit.disabled = true;
      try {
        const result = await createBandPerson(supabaseClient, currentBand.id, name);
        if (result.error) {
          showNotice(
            result.error.code === "23505"
              ? "Ya hay un integrante activo con ese nombre."
              : result.error.message,
            "error"
          );
          return;
        }

        input.value = "";
        await loadBandPeople();
        showNotice("Integrante agregado al plantel.", "success");
      } catch (error) {
        showNotice(error?.message || "No se pudo agregar el integrante.", "error");
      } finally {
        if (submit?.isConnected) submit.disabled = false;
      }
    });
  }

  if (list && !list.dataset.bound) {
    list.dataset.bound = "true";
    list.addEventListener("click", async event => {
      const button = event.target.closest("button");
      if (!button || !window.bandabaseIsAdmin?.() || !currentBand?.id) return;

      const personId = button.dataset.saveBandPerson ||
        button.dataset.toggleBandPerson ||
        button.dataset.linkBandPerson ||
        button.dataset.unlinkBandPerson;
      if (!personId) return;

      const person = allBandPeople.find(item => item.id === personId);
      if (!person) return;

      button.disabled = true;
      try {
        let changes = null;
        if (button.hasAttribute("data-save-band-person")) {
          const row = button.closest("[data-band-person-row]");
          const name = row?.querySelector("[data-band-person-name]")?.value.trim();
          if (!name) {
            showNotice("El nombre no puede quedar vacío.", "error");
            return;
          }
          changes = { display_name: name };
        } else if (button.hasAttribute("data-toggle-band-person")) {
          changes = { active: !person.active };
        } else if (button.hasAttribute("data-link-band-person")) {
          const row = button.closest("[data-band-person-row]");
          const userId = row?.querySelector("[data-band-person-link-choice]")?.value;
          if (!userId) {
            showNotice("Elegí una cuenta para vincular.", "error");
            return;
          }
          changes = { linked_user_id: userId };
        } else if (button.hasAttribute("data-unlink-band-person")) {
          changes = { linked_user_id: null };
        }

        const result = await updateBandPerson(
          supabaseClient,
          currentBand.id,
          personId,
          changes
        );
        if (result.error) {
          showNotice(
            result.error.code === "23505"
              ? "Esa cuenta ya está vinculada a otro integrante."
              : result.error.message,
            "error"
          );
          return;
        }

        await loadBandPeople();
        showNotice("Plantel actualizado.", "success");
      } catch (error) {
        showNotice(error?.message || "No se pudo actualizar el plantel.", "error");
      } finally {
        if (button.isConnected) button.disabled = false;
      }
    });
  }
}

bindBandPeopleEvents();


function renderProfileInstrumentPicker(selected) {
  const picker = document.getElementById("profileInstrumentPicker");
  if (!picker) return;

  const values = normalizeBandInstruments(selected);
  picker.innerHTML = BAND_INSTRUMENT_OPTIONS.map(option =>
    '<label class="profile-instrument-option">' +
      '<input type="checkbox" data-profile-instrument="' + escapeHtml(option.value) + '"' +
      (values.includes(option.value) ? ' checked' : '') + '>' +
      '<span class="profile-instrument-option-label">' + getBandInstrumentIconHtml(option.value) + '<span>' + escapeHtml(option.label) + '</span></span>' +
    '</label>'
  ).join("");
}

function updateProfileSummary() {

  const name =
    currentProfile.full_name ||
    "Sin nombre";

  const instrument =
    formatBandInstruments(
      currentProfile.instruments
    ) ||
    currentProfile.instrument ||
    "";

  const role =
    currentProfile.role ||
    "";

  document.getElementById(
    "resumenPerfilNombre"
  ).textContent =
    name;

  document.getElementById(
    "resumenPerfilInfo"
  ).textContent =
    [instrument, role]
      .filter(Boolean)
      .join(" · ") ||
    "Sin instrumento ni rol";

}


function setProfileEditing(isEditing) {

  const profileForm =
    document.getElementById(
      "profileForm"
    );

  const profileSummary =
    document.getElementById(
      "profileSummary"
    );

  const profileEditBtn =
    document.getElementById(
      "profileEditBtn"
    );

  if (isEditing) {

    profileSummary.classList.add(
      "hidden"
    );

    profileForm.classList.remove(
      "hidden"
    );

    profileEditBtn.textContent =
      "Cancelar";

  } else {

    profileForm.classList.add(
      "hidden"
    );

    profileSummary.classList.remove(
      "hidden"
    );

    profileEditBtn.textContent =
      "Editar perfil";

  }

}


document.getElementById(
  "profileEditBtn"
).addEventListener(
  "click",
  function() {

    const editing =
      !document
        .getElementById("profileForm")
        .classList.contains("hidden");

    if (editing) {

      document.getElementById(
        "profileName"
      ).value =
        currentProfile.full_name || "";

      renderProfileInstrumentPicker(
        currentProfile.instruments
      );

      document.getElementById(
        "profileRole"
      ).value =
        currentProfile.role || "";

      setProfileEditing(false);
      return;

    }

    document.getElementById(
      "profileName"
    ).value =
      currentProfile.full_name || "";

    renderProfileInstrumentPicker(
      currentProfile.instruments
    );

    document.getElementById(
      "profileRole"
    ).value =
      currentProfile.role || "";

    setProfileEditing(true);

    document.getElementById(
      "profileName"
    ).focus();

  }
);


document.getElementById(
  "profileForm"
).addEventListener(
  "submit",
  async function(event) {

    event.preventDefault();

    if (!currentUser || !currentBand) {
      return;
    }

    const fullName =
      document.getElementById(
        "profileName"
      ).value.trim();

    const instruments =
      normalizeBandInstruments(
        Array.from(
          document.querySelectorAll(
            "#profileInstrumentPicker input[data-profile-instrument]:checked"
          )
        ).map(
          input => input.dataset.profileInstrument
        )
      );

    const instrument =
      instruments
        .map(value => getBandInstrumentOption(value)?.label)
        .filter(Boolean)
        .join(", ");

    const role =
      document.getElementById(
        "profileRole"
      ).value.trim();


    const {
      error: profileError
    } =
      await supabaseClient
        .from("profiles")
        .upsert(
          {
            user_id:
              currentUser.id,
            full_name:
              fullName || null,
            instrument:
              instrument || null,
            instruments,
            role:
              role || null
          },
          {
            onConflict:
              "user_id"
          }
        );

    if (profileError) {

      showNotice(
        profileError.message,
        "error"
      );

      return;
    }


    const {
      error: memberError
    } =
      await supabaseClient
        .from("band_members")
        .update({
          display_name:
            fullName || null
        })
        .eq(
          "band_id",
          currentBand.id
        )
        .eq(
          "user_id",
          currentUser.id
        );

    if (memberError) {

      showNotice(
        memberError.message,
        "error"
      );

      return;
    }

    currentProfile = {
      ...currentProfile,
      full_name:
        fullName || null,
      instrument:
        instrument || null,
      instruments,
      role:
        role || null
    };

    currentUserName.textContent =
      fullName ||
      currentUser.email ||
      "Usuario";

    showNotice(
      "Perfil guardado.",
      "success"
    );

    setProfileEditing(false);
    updateProfileSummary();

    await loadMembers();

  }
);
