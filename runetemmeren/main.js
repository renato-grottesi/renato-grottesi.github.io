(function(storyContent) {

    var story = new inkjs.Story(storyContent);
    var DB = window.CREATURE_DB || {};

    var SAVE_KEY = 'runetemmeren-save-v1';
    var NAME_KEY = 'runetemmeren-hero-name-v1';
    var savePoint = "";
    var currentMapKey = "";
    var lastHeroName = "";

    // Calibrated (x%, y%) coordinates on kart.jpg (1344x756) for all 11 Trondheim & Ler locations
    var MAP_LOCATIONS = {
        lilleby:      { x: 77.5, y: 39.5, label: "Lilleby" },
        korsvika:     { x: 77.5, y: 24.5, label: "Korsvika" },
        midtbyen:     { x: 51.5, y: 45.0, label: "Midtbyen" },
        kristiansten: { x: 70.5, y: 52.5, label: "Kristiansten festning" },
        sverresborg:  { x: 31.5, y: 54.0, label: "Sverresborg" },
        bymarka:      { x: 13.5, y: 46.5, label: "Bymarka" },
        jonsvannet:   { x: 85.0, y: 72.0, label: "Jonsvannet" },
        munkholmen:   { x: 41.5, y: 21.0, label: "Munkholmen" },
        langvannet:   { x: 44.5, y: 81.5, label: "Langvannet (Ler)" },
        vassfjellet:  { x: 17.5, y: 76.5, label: "Vassfjellet" },
        nidarosdomen: { x: 58.0, y: 63.0, label: "Nidarosdomen" }
    };

    var ENCOUNTER_TOKENS = [
        { id: "token-renato",   varName: "mott_renato",     winVar: "" },
        { id: "token-ordforer", varName: "mott_ordforer",   winVar: "seier_ordforer" },
        { id: "token-sverre",   varName: "mott_sverre",     winVar: "seier_sverre" },
        { id: "token-munk",     varName: "mott_munk",       winVar: "seier_munk" },
        { id: "token-troll",    varName: "mott_trollkonge", winVar: "seier_trollkonge" },
        { id: "token-erke",     varName: "mott_erkemester", winVar: "seier_turnering" }
    ];

    var MESTER_BADGES = [
        { id: "badge-ordforer", varName: "seier_ordforer" },
        { id: "badge-sverre",   varName: "seier_sverre" },
        { id: "badge-munk",     varName: "seier_munk" },
        { id: "badge-troll",    varName: "seier_trollkonge" },
        { id: "badge-nidaros",  varName: "seier_turnering" }
    ];

    var TYPE_PALETTES = {
        1: { label: "🌿 Skog",   bg: "#ecfdf5", main: "#2e7d32", light: "#81c784", dark: "#1b5e20", accent: "#fbc02d" },
        2: { label: "🌊 Vann",   bg: "#eff6ff", main: "#0277bd", light: "#4fc3f7", dark: "#014f86", accent: "#80deea" },
        3: { label: "🌬️ Luft",   bg: "#f0f9ff", main: "#00838f", light: "#80cbc4", dark: "#004d40", accent: "#ffd54f" },
        4: { label: "🔥 Ild",    bg: "#fff7ed", main: "#e65100", light: "#ffb74d", dark: "#8c2700", accent: "#ffee58" },
        5: { label: "❄️ Is",     bg: "#f0fdfa", main: "#376e8a", light: "#90caf9", dark: "#1e3a5f", accent: "#e0f7fa" },
        6: { label: "⚡ Mytisk", bg: "#faf5ff", main: "#6a1b9a", light: "#ce93d8", dark: "#38006b", accent: "#ffd54f" }
    };

    var revealedSet = {};
    var prevBadgeState = {};
    var prevSlotIds = { 1: 0, 2: 0, 3: 0 };
    var globalTagTheme;

    var globalTags = story.globalTags;
    if (globalTags) {
        for (var i = 0; i < story.globalTags.length; i++) {
            var splitTag = splitPropertyTag(story.globalTags[i]);
            if (splitTag && splitTag.property == "theme") {
                globalTagTheme = splitTag.val;
            }
        }
    }

    var storyContainer = document.querySelector('#story');
    var outerScrollContainer = document.querySelector('.outerContainer');
    var heroMarkerEl = document.getElementById('hero-marker');
    var mapLocationEl = document.getElementById('map-location');
    var mapProgressEl = document.getElementById('map-progress');
    var bylineEl = document.querySelector('.byline');

    try {
        lastHeroName = window.localStorage.getItem(NAME_KEY) || "";
    } catch (e) {}

    setupTheme(globalTagTheme);
    var hasSave = loadSavePoint();
    setupButtons(hasSave);

    if (hasSave) {
        syncHeroByline();
        savePoint = story.state.toJson();
        continueStory(true);
    } else {
        updateMapAndPartyState(false, false);
        showNamePrompt();
    }

    function sanitizeHeroName(raw) {
        if (!raw) return "";
        return raw.replace(/[<>&"]/g, "").replace(/\s+/g, " ").trim().slice(0, 26);
    }

    function getHeroName() {
        try {
            var n = story.variablesState["navn"];
            if (n && String(n).trim().length > 0) return String(n).trim();
        } catch (e) {}
        return "Oliver";
    }

    function syncHeroByline() {
        if (!bylineEl) return;
        bylineEl.textContent = getHeroName() + "s reise fra Lilleby til Nidarosdomen";
    }

    function showNamePrompt() {
        removeAll(".namePrompt");

        var formEl = document.createElement("form");
        formEl.className = "namePrompt";
        formEl.innerHTML =
            '<label class="namePromptLabel" for="hero-name-input">Hva heter dagens runetemmer?</label>' +
            '<div class="namePromptRow">' +
                '<input id="hero-name-input" class="nameInput" type="text" maxlength="26" placeholder="Skriv navnet ditt (f.eks. Oliver) ..." autocomplete="off" />' +
                '<button type="submit" class="nameSubmitBtn">Start eventyret!</button>' +
            '</div>';

        storyContainer.appendChild(formEl);

        var inputEl = formEl.querySelector("#hero-name-input");
        if (inputEl) {
            inputEl.value = lastHeroName;
            setTimeout(function() {
                inputEl.focus();
                inputEl.select();
            }, 30);
        }

        formEl.addEventListener("submit", function(event) {
            event.preventDefault();
            var chosen = sanitizeHeroName(inputEl ? inputEl.value : "");
            if (!chosen) {
                chosen = "Oliver";
            }
            lastHeroName = chosen;
            try {
                window.localStorage.setItem(NAME_KEY, chosen);
            } catch (e) {}

            story.variablesState["navn"] = chosen;
            syncHeroByline();
            removeAll(".namePrompt");

            savePoint = story.state.toJson();
            continueStory(true);
        });
    }

    // Modular original SVG generator for all 14 Nordic creature shapes!
    function renderCreatureSvg(c) {
        if (!c) return "";
        var pal = TYPE_PALETTES[c.type] || TYPE_PALETTES[1];
        var m = pal.main, l = pal.light, d = pal.dark, a = pal.accent;
        var shape = c.shape || "mammal";
        var tier = c.tier || 1;
        var body = "";

        if (tier >= 3) {
            body += '<circle cx="20" cy="21" r="16.5" fill="none" stroke="' + a + '" stroke-width="' + (tier === 4 ? "2" : "1.2") + '" stroke-dasharray="3 2" opacity="0.85"/>';
        }

        switch (shape) {
            case "bee":
                body +=
                    '<ellipse cx="14" cy="12" rx="6.5" ry="4.2" transform="rotate(-24 14 12)" fill="#e0f7fa" stroke="' + d + '" stroke-width="1.1" opacity="0.9"/>' +
                    '<ellipse cx="26" cy="12" rx="6.5" ry="4.2" transform="rotate(24 26 12)" fill="#e0f7fa" stroke="' + d + '" stroke-width="1.1" opacity="0.9"/>' +
                    '<polygon points="20,34 17.5,29 22.5,29" fill="' + d + '"/>' +
                    '<ellipse cx="20" cy="21.5" rx="9.5" ry="8.5" fill="#fbc02d" stroke="' + d + '" stroke-width="1.4"/>' +
                    '<path d="M11.5 19.5 Q20 21.5 28.5 19.5 M11.5 24 Q20 26 28.5 24" fill="none" stroke="#1e293b" stroke-width="2.5" stroke-linecap="round"/>' +
                    '<path d="M17 13.5 L14.5 9 M23 13.5 L25.5 9" stroke="' + d + '" stroke-width="1.3" stroke-linecap="round"/>' +
                    '<circle cx="16.8" cy="17.2" r="1.4" fill="#111827"/>' +
                    '<circle cx="23.2" cy="17.2" r="1.4" fill="#111827"/>';
                break;

            case "frog":
                body +=
                    '<ellipse cx="11.5" cy="27.5" rx="4.5" ry="3.2" fill="' + m + '" stroke="' + d + '" stroke-width="1.2"/>' +
                    '<ellipse cx="28.5" cy="27.5" rx="4.5" ry="3.2" fill="' + m + '" stroke="' + d + '" stroke-width="1.2"/>' +
                    '<ellipse cx="20" cy="23.5" rx="10.5" ry="8.2" fill="' + m + '" stroke="' + d + '" stroke-width="1.4"/>' +
                    '<ellipse cx="20" cy="25.8" rx="7.2" ry="4.6" fill="' + l + '" opacity="0.75"/>' +
                    '<circle cx="14.5" cy="14.8" r="3.8" fill="' + m + '" stroke="' + d + '" stroke-width="1.3"/>' +
                    '<circle cx="25.5" cy="14.8" r="3.8" fill="' + m + '" stroke="' + d + '" stroke-width="1.3"/>' +
                    '<circle cx="14.5" cy="14.8" r="2" fill="#fffde7"/><circle cx="14.5" cy="14.8" r="1.1" fill="#111827"/>' +
                    '<circle cx="25.5" cy="14.8" r="2" fill="#fffde7"/><circle cx="25.5" cy="14.8" r="1.1" fill="#111827"/>' +
                    '<path d="M13.5 21.8 Q20 25 26.5 21.8" fill="none" stroke="' + d + '" stroke-width="1.4" stroke-linecap="round"/>';
                break;

            case "toad":
                body +=
                    '<ellipse cx="20" cy="24.5" rx="12.5" ry="9.2" fill="' + m + '" stroke="' + d + '" stroke-width="1.5"/>' +
                    '<ellipse cx="20" cy="27" rx="8.5" ry="4.8" fill="' + l + '" opacity="0.6"/>' +
                    '<circle cx="12.5" cy="22.5" r="1.6" fill="' + d + '" opacity="0.45"/>' +
                    '<circle cx="27.5" cy="22.5" r="1.6" fill="' + d + '" opacity="0.45"/>' +
                    '<circle cx="20" cy="19.5" r="1.4" fill="' + a + '"/>' +
                    '<circle cx="14.5" cy="16" r="3.3" fill="' + l + '" stroke="' + d + '" stroke-width="1.3"/>' +
                    '<circle cx="25.5" cy="16" r="3.3" fill="' + l + '" stroke="' + d + '" stroke-width="1.3"/>' +
                    '<circle cx="14.5" cy="16.2" r="1.2" fill="#111827"/><circle cx="25.5" cy="16.2" r="1.2" fill="#111827"/>' +
                    '<path d="M14 23.8 Q20 22.4 26 23.8" fill="none" stroke="' + d + '" stroke-width="1.5" stroke-linecap="round"/>';
                break;

            case "owl":
                body +=
                    '<polygon points="11,13 13,6.5 17,12" fill="' + d + '"/>' +
                    '<polygon points="29,13 27,6.5 23,12" fill="' + d + '"/>' +
                    '<ellipse cx="20" cy="22" rx="10.5" ry="11.5" fill="' + m + '" stroke="' + d + '" stroke-width="1.4"/>' +
                    '<ellipse cx="20" cy="25.5" rx="6.8" ry="6.8" fill="' + l + '" opacity="0.78"/>' +
                    '<circle cx="15.8" cy="16.8" r="3.6" fill="#fff8e1" stroke="' + d + '" stroke-width="1.2"/>' +
                    '<circle cx="24.2" cy="16.8" r="3.6" fill="#fff8e1" stroke="' + d + '" stroke-width="1.2"/>' +
                    '<circle cx="15.8" cy="16.8" r="1.7" fill="#111827"/>' +
                    '<circle cx="24.2" cy="16.8" r="1.7" fill="#111827"/>' +
                    '<polygon points="20,18.2 18.2,21.5 21.8,21.5" fill="#ffb300" stroke="' + d + '" stroke-width="0.9"/>';
                break;

            case "fox":
                body +=
                    '<path d="M26 29 C34 27, 36 18, 31.5 16 C28.5 16, 27 22, 25 26 Z" fill="' + m + '" stroke="' + d + '" stroke-width="1.3"/>' +
                    '<circle cx="32.2" cy="18.2" r="2.2" fill="#ffffff"/>' +
                    '<polygon points="10.5,18 11.5,7.5 17.5,14.5" fill="' + m + '" stroke="' + d + '" stroke-width="1.3" stroke-linejoin="round"/>' +
                    '<polygon points="27.5,18 26.5,7.5 20.5,14.5" fill="' + m + '" stroke="' + d + '" stroke-width="1.3" stroke-linejoin="round"/>' +
                    '<ellipse cx="19" cy="21.5" rx="9.5" ry="8.2" fill="' + m + '" stroke="' + d + '" stroke-width="1.4"/>' +
                    '<path d="M10.5 22.5 C13.5 21.5, 16.5 24, 19 27 C21.5 24, 24.5 21.5, 27.5 22.5 C26.5 27.5, 22.5 29.5, 19 29.5 C15.5 29.5, 11.5 27.5, 10.5 22.5 Z" fill="#ffffff"/>' +
                    '<circle cx="15.5" cy="20.2" r="1.4" fill="#111827"/><circle cx="22.5" cy="20.2" r="1.4" fill="#111827"/>' +
                    '<ellipse cx="19" cy="24.2" rx="1.7" ry="1.2" fill="#111827"/>';
                break;

            case "crab":
                body +=
                    '<path d="M11 17 C7 13, 7 8.5, 11 9.5 C13 10, 13.5 13.5, 13 16" fill="' + l + '" stroke="' + d + '" stroke-width="1.3"/>' +
                    '<path d="M29 17 C33 13, 33 8.5, 29 9.5 C27 10, 26.5 13.5, 27 16" fill="' + l + '" stroke="' + d + '" stroke-width="1.3"/>' +
                    '<path d="M8 25 L5 28 M9 28 L6 31 M32 25 L35 28 M31 28 L34 31" stroke="' + d + '" stroke-width="1.6" stroke-linecap="round"/>' +
                    '<ellipse cx="20" cy="23.5" rx="11" ry="8" fill="' + m + '" stroke="' + d + '" stroke-width="1.4"/>' +
                    '<circle cx="16.2" cy="16.5" r="2" fill="#ffffff" stroke="' + d + '" stroke-width="1"/><circle cx="16.2" cy="16.5" r="1" fill="#111827"/>' +
                    '<circle cx="23.8" cy="16.5" r="2" fill="#ffffff" stroke="' + d + '" stroke-width="1"/><circle cx="23.8" cy="16.5" r="1" fill="#111827"/>';
                break;

            case "fish":
                body +=
                    '<polygon points="30,21 36,14.5 34.5,21 36,27.5" fill="' + l + '" stroke="' + d + '" stroke-width="1.2" stroke-linejoin="round"/>' +
                    '<polygon points="18,13 23,8.5 24.5,14" fill="' + a + '" stroke="' + d + '" stroke-width="1.1"/>' +
                    '<ellipse cx="18.5" cy="21" rx="11.5" ry="7.5" fill="' + m + '" stroke="' + d + '" stroke-width="1.4"/>' +
                    '<path d="M16 16.5 Q19 21 16 25.5" fill="none" stroke="' + l + '" stroke-width="1.4"/>' +
                    '<circle cx="12.5" cy="19.5" r="1.8" fill="#ffffff"/><circle cx="12.2" cy="19.5" r="1" fill="#111827"/>';
                break;

            case "bird":
                body +=
                    '<path d="M5 18 C10 11, 16 13, 18 19 L11 23 Z" fill="' + l + '" stroke="' + d + '" stroke-width="1.2"/>' +
                    '<path d="M35 18 C30 11, 24 13, 22 19 L29 23 Z" fill="' + l + '" stroke="' + d + '" stroke-width="1.2"/>' +
                    '<ellipse cx="20" cy="22.5" rx="7.5" ry="9.5" fill="' + m + '" stroke="' + d + '" stroke-width="1.4"/>' +
                    '<circle cx="20" cy="13.8" r="5.5" fill="' + m + '" stroke="' + d + '" stroke-width="1.3"/>' +
                    '<circle cx="18" cy="13.2" r="1.1" fill="#111827"/><circle cx="22" cy="13.2" r="1.1" fill="#111827"/>' +
                    '<polygon points="20,14.8 17.8,17.8 22.2,17.8" fill="#ffb300" stroke="' + d + '" stroke-width="0.9"/>';
                break;

            case "troll":
                body +=
                    '<rect x="9.5" y="13" width="21" height="20" rx="8.5" fill="' + m + '" stroke="' + d + '" stroke-width="1.5"/>' +
                    '<polygon points="12,13 15,7.5 18.5,12 21,7 24,12 27.5,8 28.5,13.5" fill="#33691e"/>' +
                    '<circle cx="15.8" cy="19" r="1.8" fill="#ffee58" stroke="' + d + '" stroke-width="0.8"/>' +
                    '<circle cx="24.2" cy="19" r="1.8" fill="#ffee58" stroke="' + d + '" stroke-width="0.8"/>' +
                    '<ellipse cx="20" cy="22.5" rx="3.4" ry="2.3" fill="' + l + '" stroke="' + d + '" stroke-width="1"/>' +
                    '<path d="M14.5 27.5 Q20 29.8 25.5 27.5" fill="none" stroke="' + d + '" stroke-width="1.4" stroke-linecap="round"/>' +
                    '<polygon points="15.5,27.6 16.8,24.8 18,27.8" fill="#ffffff"/>' +
                    '<polygon points="22,27.8 23.2,24.8 24.5,27.6" fill="#ffffff"/>';
                break;

            case "wolf":
                body +=
                    '<polygon points="10.5,17 11,6.5 17.5,13.5" fill="' + d + '" stroke="' + d + '" stroke-width="1.2"/>' +
                    '<polygon points="29.5,17 29,6.5 22.5,13.5" fill="' + d + '" stroke="' + d + '" stroke-width="1.2"/>' +
                    '<polygon points="9,22 20,11 31,22 27,32 13,32" fill="' + m + '" stroke="' + d + '" stroke-width="1.5" stroke-linejoin="round"/>' +
                    '<polygon points="15.5,19 18.5,20.5 15.5,21.5" fill="' + a + '"/>' +
                    '<polygon points="24.5,19 21.5,20.5 24.5,21.5" fill="' + a + '"/>' +
                    '<ellipse cx="20" cy="25.5" rx="3.5" ry="2.6" fill="' + l + '"/>' +
                    '<circle cx="20" cy="24.8" r="1.5" fill="#111827"/>';
                break;

            case "steed":
                body +=
                    '<path d="M14 33 L15 17 L21 10 L29 14 L28 21 L22 22 L23 33 Z" fill="' + m + '" stroke="' + d + '" stroke-width="1.4" stroke-linejoin="round"/>' +
                    '<path d="M15 17 C10.5 18, 9.5 25, 13.5 30" fill="none" stroke="' + a + '" stroke-width="3" stroke-linecap="round"/>' +
                    '<polygon points="19,11 17,5.5 21.5,9.5" fill="' + a + '" stroke="' + d + '" stroke-width="1"/>' +
                    '<circle cx="22.8" cy="15.2" r="1.3" fill="#111827"/>';
                break;

            case "golem":
                body +=
                    '<polygon points="12,9 28,9 32,20 28,33 12,33 8,20" fill="' + m + '" stroke="' + d + '" stroke-width="1.5" stroke-linejoin="round"/>' +
                    '<rect x="13.5" y="15.5" width="4.2" height="2.6" rx="1" fill="' + a + '"/>' +
                    '<rect x="22.3" y="15.5" width="4.2" height="2.6" rx="1" fill="' + a + '"/>' +
                    '<path d="M20 21 L20 29 M17 23.5 L20 21 L23 23.5 M17.5 27 L22.5 27" fill="none" stroke="' + a + '" stroke-width="1.6" stroke-linecap="round"/>';
                break;

            case "dragon":
                body +=
                    '<path d="M8 23 C6 14, 12 10, 16 16 Z" fill="' + l + '" stroke="' + d + '" stroke-width="1.2"/>' +
                    '<path d="M32 23 C34 14, 28 10, 24 16 Z" fill="' + l + '" stroke="' + d + '" stroke-width="1.2"/>' +
                    '<polygon points="15,12 13,5.5 18,10.5" fill="' + a + '" stroke="' + d + '" stroke-width="1"/>' +
                    '<polygon points="25,12 27,5.5 22,10.5" fill="' + a + '" stroke="' + d + '" stroke-width="1"/>' +
                    '<ellipse cx="20" cy="21.5" rx="8.5" ry="9.5" fill="' + m + '" stroke="' + d + '" stroke-width="1.5"/>' +
                    '<circle cx="16.8" cy="18.5" r="1.5" fill="' + a + '"/>' +
                    '<circle cx="23.2" cy="18.5" r="1.5" fill="' + a + '"/>' +
                    '<path d="M16.5 25.5 Q20 28 23.5 25.5" fill="none" stroke="#ffffff" stroke-width="1.3" stroke-linecap="round"/>';
                break;

            default: // mammal
                body +=
                    '<circle cx="12.5" cy="12.5" r="3.6" fill="' + m + '" stroke="' + d + '" stroke-width="1.3"/>' +
                    '<circle cx="27.5" cy="12.5" r="3.6" fill="' + m + '" stroke="' + d + '" stroke-width="1.3"/>' +
                    '<ellipse cx="20" cy="22" rx="10.5" ry="9.5" fill="' + m + '" stroke="' + d + '" stroke-width="1.4"/>' +
                    '<ellipse cx="20" cy="24.8" rx="5.2" ry="4" fill="' + l + '"/>' +
                    '<circle cx="16.2" cy="19.2" r="1.3" fill="#111827"/><circle cx="23.8" cy="19.2" r="1.3" fill="#111827"/>' +
                    '<ellipse cx="20" cy="23.5" rx="2" ry="1.3" fill="#111827"/>';
                break;
        }

        if (tier === 4) {
            body += '<polygon points="15.5,7.8 17.5,3.5 20,6.2 22.5,3.5 24.5,7.8" fill="#ffd54f" stroke="#7c5600" stroke-width="0.9" stroke-linejoin="round"/>';
        }

        return '<svg viewBox="0 0 40 38" aria-hidden="true">' + body + '</svg>';
    }

    function getEvoRequirement(c) {
        if (!c || !c.evo || c.evo <= 0) return 0;
        if (c.tier === 1) return 2;
        if (c.tier === 2) return 3;
        if (c.tier === 3) return 4;
        return 0;
    }

    function isCurrentlyInCombat() {
        var choices = story.currentChoices || [];
        for (var i = 0; i < choices.length; i++) {
            var t = choices[i].text || "";
            if (t.indexOf("⚔️") !== -1 || t.indexOf("Spesial:") !== -1 || t.indexOf("Send frem ") !== -1 || t.indexOf("Tilbake til kampen") !== -1) {
                return true;
            }
        }
        return false;
    }

    function updatePartyBelt(animate) {
        var belteBonus = Number(story.variablesState["belte_bonus"] || 0);
        var aktivSlot = Number(story.variablesState["aktiv_slot"] || 1);
        var inCombat = isCurrentlyInCombat();

        for (var s = 1; s <= 3; s++) {
            var cardEl = document.getElementById("rune-slot-" + s);
            if (!cardEl) continue;

            var id = Number(story.variablesState["rune_" + s] || 0);
            var hp = Number(story.variablesState["rune_" + s + "_hp"] || 0);
            var xp = Number(story.variablesState["rune_" + s + "_xp"] || 0);
            var c = DB[String(id)];

            var prevId = prevSlotIds[s] || 0;
            prevSlotIds[s] = id;

            if (!id || !c) {
                cardEl.className = "runeCard empty";
                cardEl.title = "Runestein " + s + " er ledig – tem en vill skapning med Honningkake!";
                cardEl.innerHTML = '<span>🔮 Runestein ' + s + ' · Ledig</span>';
                continue;
            }

            var maxHp = c.hp + belteBonus * 5;
            if (hp < 0) hp = 0;
            if (hp > maxHp) hp = maxHp;
            var pct = maxHp > 0 ? Math.round((hp * 100) / maxHp) : 0;
            var hpColorClass = pct <= 25 ? " low" : (pct <= 55 ? " mid" : "");

            var pal = TYPE_PALETTES[c.type] || TYPE_PALETTES[1];
            var stars = "★".repeat(c.tier || 1);
            var req = getEvoRequirement(c);
            var evoHtml = "";
            if (req <= 0) {
                evoHtml = '<span class="runeEvoTag">👑 Maks</span>';
            } else if (xp >= req) {
                evoHtml = '<span class="runeEvoTag ready">✨ Klar!</span>';
            } else {
                evoHtml = '<span class="runeEvoTag" title="Kampgnist mot neste utvikling">⚡ ' + xp + '/' + req + '</span>';
            }

            var classes = ["runeCard"];
            if (inCombat && aktivSlot === s && hp > 0) classes.push("activeSlot");
            if (hp <= 0) classes.push("fainted");
            cardEl.className = classes.join(" ");

            var nextEvo = (c.evo && DB[String(c.evo)]) ? (" → Utvikler seg til " + DB[String(c.evo)].name) : " (Toppform!)";
            cardEl.title = "Runestein " + s + ": " + c.name + " (" + pal.label + ") · " + hp + "/" + maxHp + " HP · Angrep: " + c.m1 + " / " + c.m2 + nextEvo;

            cardEl.innerHTML =
                '<div class="runeIconWrap" style="background:' + pal.bg + '">' +
                    renderCreatureSvg(c) +
                '</div>' +
                '<div class="runeInfo">' +
                    '<div class="runeTopRow">' +
                        '<span class="runeName">' + c.name + '</span>' +
                        '<span class="runeStars">' + stars + '</span>' +
                    '</div>' +
                    '<div class="hpTrack"><div class="hpFill' + hpColorClass + '" style="width:' + pct + '%"></div></div>' +
                    '<div class="runeMetaRow">' +
                        '<span>' + (hp > 0 ? (hp + '/' + maxHp + ' ❤️') : '💫 Utslitt') + '</span>' +
                        evoHtml +
                    '</div>' +
                '</div>';

            if (animate && prevId !== id && isAnimationEnabled()) {
                cardEl.classList.remove("evolvedPop");
                void cardEl.offsetWidth;
                cardEl.classList.add("evolvedPop");
            }
        }
    }

    function updateMapAndPartyState(animate, showHero) {
        if (showHero === undefined) showHero = true;

        // 1. Move Trondheim Runetemmer marker
        if (heroMarkerEl) {
            if (!showHero) {
                heroMarkerEl.classList.add("hidden");
            } else {
                var wasHiddenHero = heroMarkerEl.classList.contains("hidden");
                heroMarkerEl.classList.remove("hidden");
                var key = "lilleby";
                try {
                    var v = story.variablesState["kart_sted"];
                    if (v && MAP_LOCATIONS[v]) key = v;
                } catch (e) {}

                var loc = MAP_LOCATIONS[key] || MAP_LOCATIONS.lilleby;
                var moved = (currentMapKey !== "" && currentMapKey !== key) || wasHiddenHero;
                currentMapKey = key;

                heroMarkerEl.style.left = loc.x + "%";
                heroMarkerEl.style.top = loc.y + "%";
                heroMarkerEl.title = getHeroName() + " er her: " + loc.label;

                if (mapLocationEl) {
                    mapLocationEl.textContent = "📍 " + getHeroName() + ": " + loc.label;
                }

                if (moved && (animate || wasHiddenHero) && isAnimationEnabled()) {
                    heroMarkerEl.classList.remove("hopping");
                    void heroMarkerEl.offsetWidth;
                    heroMarkerEl.classList.add("hopping");
                }
            }
        }

        // 2. Pop in encountered mentor & local Trondheim bosses!
        for (var i = 0; i < ENCOUNTER_TOKENS.length; i++) {
            var item = ENCOUNTER_TOKENS[i];
            var el = document.getElementById(item.id);
            if (!el) continue;
            var isMet = false;
            var isWon = false;
            try {
                isMet = Boolean(story.variablesState[item.varName]);
                if (item.winVar) isWon = Boolean(story.variablesState[item.winVar]);
            } catch (e) {}

            el.classList.toggle("defeated", isWon);

            if (isMet) {
                var wasHidden = !revealedSet[item.id];
                revealedSet[item.id] = true;
                el.classList.remove("hidden");
                if (wasHidden && animate && isAnimationEnabled()) {
                    el.classList.remove("popIn");
                    void el.offsetWidth;
                    el.classList.add("popIn");
                }
            } else {
                revealedSet[item.id] = false;
                el.classList.add("hidden");
                el.classList.remove("popIn");
            }
        }

        // 3. Update Top-Left 4 Mesterruner + Nidaros Crown HUD
        var mesterCount = 0;
        for (var b = 0; b < MESTER_BADGES.length; b++) {
            var bd = MESTER_BADGES[b];
            var bEl = document.getElementById(bd.id);
            var unlocked = false;
            try {
                unlocked = Boolean(story.variablesState[bd.varName]);
            } catch (e) {}
            if (b < 4 && unlocked) mesterCount++;

            if (bEl) {
                var wasUnlocked = Boolean(prevBadgeState[bd.id]);
                prevBadgeState[bd.id] = unlocked;
                bEl.classList.toggle("locked", !unlocked);
                if (animate && unlocked && !wasUnlocked && isAnimationEnabled()) {
                    bEl.classList.remove("pulse");
                    void bEl.offsetWidth;
                    bEl.classList.add("pulse");
                }
            }
        }

        var champWon = Boolean(story.variablesState["seier_turnering"]);
        if (mapProgressEl) {
            mapProgressEl.textContent = champWon
                ? "👑 Stormester av Trondheim!"
                : ("🏆 " + mesterCount + "/4 Mesterruner");
        }

        // 4. Update Top-Right Coins & Supplies HUD
        var mynter = Number(story.variablesState["mynter"] || 0);
        var vafler = Number(story.variablesState["vafler"] || 0);
        var honning = Number(story.variablesState["honningkaker"] || 0);
        var gull = Number(story.variablesState["gullhonning"] || 0);
        var krystall = Number(story.variablesState["runekrystaller"] || 0);

        var elMynter = document.getElementById("inv-mynter");
        var elVafler = document.getElementById("inv-vafler");
        var elHonning = document.getElementById("inv-honning");
        var elGull = document.getElementById("inv-gullhonning");
        var elKrystall = document.getElementById("inv-krystall");

        if (elMynter) elMynter.textContent = "💰 " + mynter;
        if (elVafler) elVafler.textContent = "🧇 " + vafler;
        if (elHonning) elHonning.textContent = "🍯 " + honning;
        if (elGull) {
            elGull.textContent = "✨ " + gull;
            elGull.classList.toggle("hidden", gull <= 0);
        }
        if (elKrystall) {
            elKrystall.textContent = "💎 " + krystall;
            elKrystall.classList.toggle("hidden", krystall <= 0);
        }

        // 5. Update the 3-Rune-Stone live party belt!
        updatePartyBelt(animate);
    }

    function continueStory(firstTime) {
        var delay = 0.0;
        var previousBottomEdge = firstTime ? 0 : contentBottomEdgeY();

        while (story.canContinue) {
            var paragraphText = story.Continue();
            var tags = story.currentTags;

            var customClasses = [];
            for (var i = 0; i < tags.length; i++) {
                var tag = tags[i];
                var splitTag = splitPropertyTag(tag);
                if (splitTag) {
                    splitTag.property = splitTag.property.toUpperCase();
                }

                if (splitTag && splitTag.property == "CLASS") {
                    customClasses.push(splitTag.val);
                } else if (tag == "CLEAR" || tag == "RESTART") {
                    removeAll("p");
                    removeAll("img");
                    removeAll(".turnDivider");
                    setVisible(".header", false);
                    if (tag == "RESTART") {
                        restart();
                        return;
                    }
                }
            }

            if (paragraphText.trim().length == 0) {
                continue;
            }

            var paragraphElement = document.createElement('p');
            paragraphElement.innerHTML = paragraphText;
            storyContainer.appendChild(paragraphElement);

            for (var i = 0; i < customClasses.length; i++)
                paragraphElement.classList.add(customClasses[i]);

            showAfter(delay, paragraphElement);
            delay += 150.0;
        }

        story.currentChoices.forEach(function(choice) {
            var choiceTags = choice.tags || [];
            var customClasses = [];
            var isClickable = true;
            for (var i = 0; i < choiceTags.length; i++) {
                var choiceTag = choiceTags[i];
                var splitTag = splitPropertyTag(choiceTag);
                if (splitTag) {
                    splitTag.property = splitTag.property.toUpperCase();
                }
                if (choiceTag.toUpperCase() == "UNCLICKABLE") {
                    isClickable = false;
                }
                if (splitTag && splitTag.property == "CLASS") {
                    customClasses.push(splitTag.val);
                }
            }

            var choiceParagraphElement = document.createElement('p');
            choiceParagraphElement.classList.add("choice");
            for (var i = 0; i < customClasses.length; i++)
                choiceParagraphElement.classList.add(customClasses[i]);

            if (isClickable) {
                choiceParagraphElement.innerHTML = '<a href="#">' + choice.text + '</a>';
            } else {
                choiceParagraphElement.innerHTML = '<span class="unclickable">' + choice.text + '</span>';
            }
            storyContainer.appendChild(choiceParagraphElement);

            showAfter(delay, choiceParagraphElement);
            delay += 130.0;

            if (isClickable) {
                var choiceAnchorEl = choiceParagraphElement.querySelectorAll("a")[0];
                choiceAnchorEl.addEventListener("click", function(event) {
                    event.preventDefault();
                    storyContainer.style.height = contentBottomEdgeY() + "px";
                    removeAll(".choice");
                    markPreviousAsReadAndInsertDivider(choice.text);
                    story.ChooseChoiceIndex(choice.index);
                    savePoint = story.state.toJson();
                    continueStory();
                });
            }
        });

        updateMapAndPartyState(!firstTime);

        storyContainer.style.height = "";

        if (!firstTime) {
            var activeDivider = storyContainer.querySelector(".turnDivider.current");
            var scrollTarget = activeDivider ? Math.max(0, activeDivider.offsetTop - 12) : previousBottomEdge;
            scrollDown(scrollTarget);
        }
    }

    function markPreviousAsReadAndInsertDivider(choiceText) {
        var oldEls = storyContainer.querySelectorAll("p, img, .turnDivider");
        for (var i = 0; i < oldEls.length; i++) {
            oldEls[i].classList.add("read-past");
            oldEls[i].classList.remove("current");
        }

        var divider = document.createElement("div");
        divider.className = "turnDivider current";
        divider.setAttribute("aria-label", "Her fortsetter historien");

        var trimmed = (choiceText || "").trim();
        var isSpokenDialogue = trimmed.indexOf("«") === 0 || trimmed.indexOf('"') === 0;

        var lineLeft = document.createElement("span");
        lineLeft.className = "turnDividerLine";

        var badge = document.createElement("span");
        badge.className = "turnDividerBadge";
        badge.textContent = (!isSpokenDialogue && trimmed.length > 0) ? ("▾ " + trimmed) : "▾ Les videre";

        var lineRight = document.createElement("span");
        lineRight.className = "turnDividerLine";

        divider.appendChild(lineLeft);
        divider.appendChild(badge);
        divider.appendChild(lineRight);
        storyContainer.appendChild(divider);
    }

    function restart() {
        story.ResetState();
        savePoint = "";
        revealedSet = {};
        prevBadgeState = {};
        prevSlotIds = { 1: 0, 2: 0, 3: 0 };

        setVisible(".header", true);
        if (bylineEl) {
            bylineEl.textContent = "Fra Lilleby til Nidarosdomen";
        }

        currentMapKey = "";
        updateMapAndPartyState(false, false);
        outerScrollContainer.scrollTo(0, 0);

        showNamePrompt();
    }

    function isAnimationEnabled() {
        return window.matchMedia('(prefers-reduced-motion: no-preference)').matches;
    }

    function showAfter(delay, el) {
        if (isAnimationEnabled()) {
            el.classList.add("hide");
            setTimeout(function() { el.classList.remove("hide"); }, delay);
        } else {
            el.classList.remove("hide");
        }
    }

    function scrollDown(previousBottomEdge) {
        var target = previousBottomEdge;
        var limit = outerScrollContainer.scrollHeight - outerScrollContainer.clientHeight;
        if (target > limit) target = limit;
        if (target < 0) target = 0;

        if (!isAnimationEnabled()) {
            outerScrollContainer.scrollTo(0, target);
            return;
        }

        var start = outerScrollContainer.scrollTop;
        var dist = target - start;
        var duration = 260 + 220 * Math.abs(dist) / 100;
        if (duration > 700) duration = 700;
        var startTime = null;
        function step(time) {
            if (startTime == null) startTime = time;
            var t = (time - startTime) / duration;
            if (t > 1) t = 1;
            var lerp = 3 * t * t - 2 * t * t * t;
            outerScrollContainer.scrollTo(0, (1.0 - lerp) * start + lerp * target);
            if (t < 1) requestAnimationFrame(step);
        }
        requestAnimationFrame(step);
    }

    function contentBottomEdgeY() {
        var bottomElement = storyContainer.lastElementChild;
        return bottomElement ? bottomElement.offsetTop + bottomElement.offsetHeight : 0;
    }

    function removeAll(selector) {
        var allElements = storyContainer.querySelectorAll(selector);
        for (var i = 0; i < allElements.length; i++) {
            var el = allElements[i];
            el.parentNode.removeChild(el);
        }
    }

    function setVisible(selector, visible) {
        var allElements = storyContainer.querySelectorAll(selector);
        for (var i = 0; i < allElements.length; i++) {
            var el = allElements[i];
            if (!visible) el.classList.add("invisible");
            else el.classList.remove("invisible");
        }
    }

    function splitPropertyTag(tag) {
        var propertySplitIdx = tag.indexOf(":");
        if (propertySplitIdx !== -1) {
            return {
                property: tag.substr(0, propertySplitIdx).trim(),
                val: tag.substr(propertySplitIdx + 1).trim()
            };
        }
        return null;
    }

    function loadSavePoint() {
        try {
            var savedState = window.localStorage.getItem(SAVE_KEY);
            if (savedState) {
                story.state.LoadJson(savedState);
                return true;
            }
        } catch (e) {}
        return false;
    }

    function setupTheme(globalTagTheme) {
        var savedTheme;
        try {
            savedTheme = window.localStorage.getItem('theme');
        } catch (e) {}

        var browserDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
        if (savedTheme === "dark"
            || (savedTheme == undefined && globalTagTheme === "dark")
            || (savedTheme == undefined && globalTagTheme == undefined && browserDark))
            document.body.classList.add("dark");
    }

    function setupButtons(hasSave) {
        var rewindEl = document.getElementById("rewind");
        if (rewindEl) rewindEl.addEventListener("click", function() {
            removeAll("p");
            removeAll("img");
            removeAll(".turnDivider");
            removeAll(".namePrompt");
            restart();
        });

        var saveEl = document.getElementById("save");
        if (saveEl) saveEl.addEventListener("click", function() {
            if (!savePoint) return;
            try {
                window.localStorage.setItem(SAVE_KEY, savePoint);
                document.getElementById("reload").removeAttribute("disabled");
                window.localStorage.setItem('theme', document.body.classList.contains("dark") ? "dark" : "");
            } catch (e) {}
        });

        var reloadEl = document.getElementById("reload");
        if (!hasSave) {
            reloadEl.setAttribute("disabled", "disabled");
        }
        reloadEl.addEventListener("click", function() {
            if (reloadEl.getAttribute("disabled")) return;
            removeAll("p");
            removeAll("img");
            removeAll(".turnDivider");
            removeAll(".namePrompt");
            setVisible(".header", true);
            revealedSet = {};
            prevBadgeState = {};
            prevSlotIds = { 1: 0, 2: 0, 3: 0 };
            try {
                var savedState = window.localStorage.getItem(SAVE_KEY);
                if (savedState) story.state.LoadJson(savedState);
            } catch (e) {}
            syncHeroByline();
            continueStory(true);
        });

        var themeSwitchEl = document.getElementById("theme-switch");
        if (themeSwitchEl) themeSwitchEl.addEventListener("click", function() {
            document.body.classList.add("switched");
            document.body.classList.toggle("dark");
        });
    }

})(storyContent);
