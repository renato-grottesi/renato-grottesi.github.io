(function(storyContent) {

    var story = new inkjs.Story(storyContent);

    var SAVE_KEY = 'regnbuedalen-save-v1';
    var NAME_KEY = 'regnbuedalen-hero-name-v1';
    var savePoint = "";
    var currentMapKey = "";
    var lastHeroName = "";

    // Calibrated (x%, y%) coordinates on kart.jpg (1344x756) for all 5 rooms in Regnbuedalen
    var MAP_LOCATIONS = {
        trehytte:       { x: 22.0, y: 84.0, label: "Trehytta" },
        karamellriket:  { x: 37.0, y: 47.0, label: "Karamellriket" },
        skjelettgrotte: { x: 49.5, y: 87.5, label: "Skjelettgrotten" },
        pingvinbukta:   { x: 68.5, y: 58.0, label: "Pingvinbukta" },
        frosttoppen:    { x: 85.0, y: 28.0, label: "Frosttoppen" }
    };

    // Tokens that dynamically pop onto the top map as encountered!
    var ENCOUNTER_TOKENS = [
        { id: "token-klink",       varName: "mott_klink" },
        { id: "token-karamella", varName: "mott_karamella" },
        { id: "token-skjelett",  varName: "mott_skjelett" },
        { id: "token-pingvin",   varName: "mott_pingvin" },
        { id: "token-kongfrost",  varName: "mott_kongfrost" }
    ];

    var HUD_CHESTS = [
        { id: "hud-chest-1", varName: "kiste_trehytte", place: "Trehytta" },
        { id: "hud-chest-2", varName: "kiste_grotte",   place: "Skjelettgrotten" },
        { id: "hud-chest-3", varName: "kiste_pingvin",  place: "Pingvinbukta" }
    ];

    var revealedSet = {};
    var prevHearts = -1;
    var prevChestState = {};
    let globalTagTheme;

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
    var mapStarEl = document.getElementById('map-star');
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
        updateMapState(false, false);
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
        return "Theo";
    }

    function syncHeroByline() {
        if (!bylineEl) return;
        bylineEl.textContent = "Med " + getHeroName() + " og reven Tassen!";
    }

    function showNamePrompt() {
        removeAll(".namePrompt");

        var formEl = document.createElement("form");
        formEl.className = "namePrompt";
        formEl.innerHTML =
            '<label class="namePromptLabel" for="hero-name-input">Hva heter eventyrhelten i dag?</label>' +
            '<div class="namePromptRow">' +
                '<input id="hero-name-input" class="nameInput" type="text" maxlength="26" placeholder="Skriv navnet ditt (f.eks. Theo) ..." autocomplete="off" />' +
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
                chosen = "Theo";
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

    function updateMapState(animate, showHeroes) {
        if (showHeroes === undefined) showHeroes = true;
        // 1. Move Hero & Tassen marker
        if (heroMarkerEl) {
            if (!showHeroes) {
                heroMarkerEl.classList.add("hidden");
            } else {
                var wasHiddenHero = heroMarkerEl.classList.contains("hidden");
                heroMarkerEl.classList.remove("hidden");
                var key = "trehytte";
                try {
                    var v = story.variablesState["kart_sted"];
                    if (v && MAP_LOCATIONS[v]) key = v;
                } catch (e) {}

                var loc = MAP_LOCATIONS[key] || MAP_LOCATIONS.trehytte;
                var moved = (currentMapKey !== "" && currentMapKey !== key) || wasHiddenHero;
                currentMapKey = key;

                heroMarkerEl.style.left = loc.x + "%";
                heroMarkerEl.style.top = loc.y + "%";
                heroMarkerEl.title = getHeroName() + " og Tassen er her: " + loc.label;

                if (mapLocationEl) {
                    mapLocationEl.textContent = "📍 " + getHeroName() + " & Tassen: " + loc.label;
                }

                if (moved && (animate || wasHiddenHero) && isAnimationEnabled()) {
                    heroMarkerEl.classList.remove("hopping");
                    void heroMarkerEl.offsetWidth;
                    heroMarkerEl.classList.add("hopping");
                }
            }
        }

        // 2. Pop in encountered characters & discovered treasure chests!
        for (var i = 0; i < ENCOUNTER_TOKENS.length; i++) {
            var item = ENCOUNTER_TOKENS[i];
            var el = document.getElementById(item.id);
            if (!el) continue;
            var isMet = false;
            try {
                isMet = Boolean(story.variablesState[item.varName]);
            } catch (e) {}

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

        // 3. Update Top-Left 3 Hearts HUD
        var hearts = 3;
        try {
            var hv = Number(story.variablesState["hjerter"]);
            if (!isNaN(hv)) hearts = hv;
        } catch (e) {}

        for (var h = 1; h <= 3; h++) {
            var heartEl = document.getElementById("hud-heart-" + h);
            if (!heartEl) continue;
            var isFull = h <= hearts;
            var wasFull = prevHearts < 0 ? isFull : (h <= prevHearts);
            heartEl.classList.toggle("full", isFull);
            heartEl.classList.toggle("empty", !isFull);
            heartEl.title = isFull ? ("Hjerte " + h + " (fullt)") : ("Hjerte " + h + " (tomt)");
            if (animate && prevHearts >= 0 && isFull !== wasFull && isAnimationEnabled()) {
                heartEl.classList.remove("pulse");
                void heartEl.offsetWidth;
                heartEl.classList.add("pulse");
            }
        }
        prevHearts = hearts;

        // 4. Update Top-Right 3 Chests HUD (Closed vs Open!)
        for (var c = 0; c < HUD_CHESTS.length; c++) {
            var ch = HUD_CHESTS[c];
            var chestEl = document.getElementById(ch.id);
            if (!chestEl) continue;
            var isOpen = false;
            try {
                isOpen = Boolean(story.variablesState[ch.varName]);
            } catch (e) {}
            var wasOpen = Boolean(prevChestState[ch.id]);
            prevChestState[ch.id] = isOpen;

            chestEl.classList.toggle("open", isOpen);
            chestEl.classList.toggle("closed", !isOpen);
            chestEl.title = "Skattekiste i " + ch.place + (isOpen ? " (åpnet!)" : " (lukket)");

            if (animate && isOpen && !wasOpen && isAnimationEnabled()) {
                chestEl.classList.remove("pulse");
                void chestEl.offsetWidth;
                chestEl.classList.add("pulse");
            }
        }

        // 5. Show Sugar Star badge in footer once recovered
        if (mapStarEl) {
            var hasStar = false;
            try {
                hasStar = Boolean(story.variablesState["har_sukkerstjerne"]);
            } catch (e) {}
            mapStarEl.textContent = hasStar ? "⭐ Sukkerstjernen!" : "";
        }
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
            delay += 180.0;
        }

        updateMapState(!firstTime);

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
                choiceParagraphElement.innerHTML = `<a href='#'>${choice.text}</a>`;
            } else {
                choiceParagraphElement.innerHTML = `<span class='unclickable'>${choice.text}</span>`;
            }
            storyContainer.appendChild(choiceParagraphElement);

            showAfter(delay, choiceParagraphElement);
            delay += 160.0;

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
        prevHearts = -1;
        prevChestState = {};

        setVisible(".header", true);
        if (bylineEl) {
            bylineEl.textContent = "Med Theo og Tassen";
        }

        currentMapKey = "";
        updateMapState(false, false);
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
        var duration = 280 + 250 * dist / 100;
        var startTime = null;
        function step(time) {
            if (startTime == null) startTime = time;
            var t = (time - startTime) / duration;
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
            let savedState = window.localStorage.getItem(SAVE_KEY);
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
        let rewindEl = document.getElementById("rewind");
        if (rewindEl) rewindEl.addEventListener("click", function() {
            removeAll("p");
            removeAll("img");
            removeAll(".turnDivider");
            removeAll(".namePrompt");
            restart();
        });

        let saveEl = document.getElementById("save");
        if (saveEl) saveEl.addEventListener("click", function() {
            if (!savePoint) return;
            try {
                window.localStorage.setItem(SAVE_KEY, savePoint);
                document.getElementById("reload").removeAttribute("disabled");
                window.localStorage.setItem('theme', document.body.classList.contains("dark") ? "dark" : "");
            } catch (e) {}
        });

        let reloadEl = document.getElementById("reload");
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
            prevHearts = -1;
            prevChestState = {};
            try {
                let savedState = window.localStorage.getItem(SAVE_KEY);
                if (savedState) story.state.LoadJson(savedState);
            } catch (e) {}
            syncHeroByline();
            continueStory(true);
        });

        let themeSwitchEl = document.getElementById("theme-switch");
        if (themeSwitchEl) themeSwitchEl.addEventListener("click", function() {
            document.body.classList.add("switched");
            document.body.classList.toggle("dark");
        });
    }

})(storyContent);
