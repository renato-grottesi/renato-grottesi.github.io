(function(storyContent) {

    // Create ink story from the content using inkjs
    var story = new inkjs.Story(storyContent);

    var SAVE_KEY = 'solriket-save-v1';
    var NAME_KEY = 'solriket-hero-name-v1';
    var savePoint = "";
    var currentMapKey = "";
    var lastHeroName = "";

    // Calibrated (x%, y%) coordinates on kart.jpg (1344x756) for every location & shop
    var MAP_LOCATIONS = {
        grotte:      { x: 11.8, y: 84.0, label: "Grotten" },
        grotte_sti:  { x: 24.5, y: 83.5, label: "Stien ut fra grotten" },
        veikryss:    { x: 33.8, y: 77.5, label: "Veikrysset" },
        skog:        { x: 19.0, y: 56.5, label: "Skogen" },
        grasmark:    { x: 47.0, y: 46.5, label: "Gressmarken" },
        by:          { x: 25.0, y: 34.0, label: "Solbyen" },
        matbutikk:   { x: 31.5, y: 38.0, label: "Matbutikken – Solbyen" },
        vapenhus:    { x: 36.0, y: 36.5, label: "Våpenhuset – Solbyen" },
        klesbutikk:  { x: 40.5, y: 38.0, label: "Klesbutikken – Solbyen" },
        festning:    { x: 63.5, y: 74.5, label: "Festningen" },
        arena:       { x: 78.5, y: 50.5, label: "Arenaen" },
        slott:       { x: 86.0, y: 29.5, label: "Slottet" },
        aurora:      { x: 88.7, y: 13.5, label: "Soltårnet – Prinsesse Aurora" }
    };

    let globalTagTheme;

    var globalTags = story.globalTags;
    if( globalTags ) {
        for(var i=0; i<story.globalTags.length; i++) {
            var globalTag = story.globalTags[i];
            var splitTag = splitPropertyTag(globalTag);

            if( splitTag && splitTag.property == "theme" ) {
                globalTagTheme = splitTag.val;
            }
            else if( splitTag && splitTag.property == "author" ) {
                var byline = document.querySelector('.byline');
                byline.innerHTML = "by "+splitTag.val;
            }
        }
    }

    var storyContainer = document.querySelector('#story');
    var outerScrollContainer = document.querySelector('.outerContainer');
    var heroMarkerEl = document.getElementById('hero-marker');
    var mapLocationEl = document.getElementById('map-location');
    var bylineEl = document.querySelector('.byline');

    try {
        lastHeroName = window.localStorage.getItem(NAME_KEY) || "";
    } catch (e) {}

    // page features setup
    setupTheme(globalTagTheme);
    var hasSave = loadSavePoint();
    setupButtons(hasSave);

    if (hasSave) {
        syncHeroByline();
        savePoint = story.state.toJson();
        continueStory(true);
    } else {
        updateMapMarker(false);
        showNamePrompt();
    }

    function sanitizeHeroName(raw) {
        if (!raw) return "";
        return raw.replace(/[<>&"]/g, "").replace(/\s+/g, " ").trim().slice(0, 28);
    }

    function getHeroName() {
        try {
            var n = story.variablesState["navn"];
            if (n && String(n).trim().length > 0) return String(n).trim();
        } catch (e) {}
        return "Helten";
    }

    function syncHeroByline() {
        if (!bylineEl) return;
        var currentName = getHeroName();
        bylineEl.textContent = "Solriket · Helten: " + currentName;
    }

    function showNamePrompt() {
        removeAll(".namePrompt");

        var formEl = document.createElement("form");
        formEl.className = "namePrompt";
        formEl.innerHTML =
            '<label class="namePromptLabel" for="hero-name-input">Hva heter dagens helt?</label>' +
            '<div class="namePromptRow">' +
                '<input id="hero-name-input" class="nameInput" type="text" maxlength="28" placeholder="Skriv navnet ditt ..." autocomplete="off" />' +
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

    function updateMapMarker(animateHop) {
        if (!heroMarkerEl) return;
        var key = "grotte";
        try {
            var v = story.variablesState["kart_sted"];
            if (v && MAP_LOCATIONS[v]) {
                key = v;
            }
        } catch (e) {}

        var loc = MAP_LOCATIONS[key] || MAP_LOCATIONS.grotte;
        var moved = (currentMapKey !== "" && currentMapKey !== key);
        currentMapKey = key;

        heroMarkerEl.style.left = loc.x + "%";
        heroMarkerEl.style.top = loc.y + "%";
        heroMarkerEl.title = getHeroName() + " er her: " + loc.label;

        if (mapLocationEl) {
            mapLocationEl.textContent = "📍 " + loc.label;
        }

        if (moved && animateHop && isAnimationEnabled()) {
            heroMarkerEl.classList.remove("hopping");
            void heroMarkerEl.offsetWidth;
            heroMarkerEl.classList.add("hopping");
        }
    }

    // Main story processing function. Each time this is called it generates
    // all the next content up as far as the next set of choices.
    function continueStory(firstTime) {

        var delay = 0.0;

        // Don't over-scroll past new content
        var previousBottomEdge = firstTime ? 0 : contentBottomEdgeY();

        // Generate story text - loop through available content
        while(story.canContinue) {

            // Get ink to generate the next paragraph
            var paragraphText = story.Continue();
            var tags = story.currentTags;

            // Any special tags included with this line
            var customClasses = [];
            for(var i=0; i<tags.length; i++) {
                var tag = tags[i];
                var splitTag = splitPropertyTag(tag);
                if (splitTag) {
                    splitTag.property = splitTag.property.toUpperCase();
                }

                // AUDIO: src
                if( splitTag && splitTag.property == "AUDIO" ) {
                  if('audio' in this) {
                    this.audio.pause();
                    this.audio.removeAttribute('src');
                    this.audio.load();
                  }
                  this.audio = new Audio(splitTag.val);
                  this.audio.play();
                }

                // AUDIOLOOP: src
                else if( splitTag && splitTag.property == "AUDIOLOOP" ) {
                  if('audioLoop' in this) {
                    this.audioLoop.pause();
                    this.audioLoop.removeAttribute('src');
                    this.audioLoop.load();
                  }
                  this.audioLoop = new Audio(splitTag.val);
                  this.audioLoop.play();
                  this.audioLoop.loop = true;
                }

                // IMAGE: src
                if( splitTag && splitTag.property == "IMAGE" ) {
                    var imageElement = document.createElement('img');
                    imageElement.src = splitTag.val;
                    storyContainer.appendChild(imageElement);

                    imageElement.onload = () => {
                        scrollDown(previousBottomEdge);
                    };

                    showAfter(delay, imageElement);
                    delay += 200.0;
                }

                // LINK: url
                else if( splitTag && splitTag.property == "LINK" ) {
                    window.location.href = splitTag.val;
                }

                // LINKOPEN: url
                else if( splitTag && splitTag.property == "LINKOPEN" ) {
                    window.open(splitTag.val);
                }

                // BACKGROUND: src
                else if( splitTag && splitTag.property == "BACKGROUND" ) {
                    outerScrollContainer.style.backgroundImage = 'url('+splitTag.val+')';
                }

                // CLASS: className
                else if( splitTag && splitTag.property == "CLASS" ) {
                    customClasses.push(splitTag.val);
                }

                // MAP: locationKey (optional tag override)
                else if( splitTag && splitTag.property == "MAP" ) {
                    if (MAP_LOCATIONS[splitTag.val]) {
                        story.variablesState["kart_sted"] = splitTag.val;
                    }
                }

                // CLEAR - removes all existing content.
                // RESTART - clears everything and restarts the story from the beginning
                else if( tag == "CLEAR" || tag == "RESTART" ) {
                    removeAll("p");
                    removeAll("img");
                    removeAll(".turnDivider");

                    setVisible(".header", false);

                    if( tag == "RESTART" ) {
                        restart();
                        return;
                    }
                }
            }

            // Skip empty paragraphs
            if (paragraphText.trim().length == 0) {
                continue;
            }

            // Create paragraph element (initially hidden)
            var paragraphElement = document.createElement('p');
            paragraphElement.innerHTML = paragraphText;
            storyContainer.appendChild(paragraphElement);

            // Add any custom classes derived from ink tags
            for(var i=0; i<customClasses.length; i++)
                paragraphElement.classList.add(customClasses[i]);

            // Fade in paragraph after a short delay
            showAfter(delay, paragraphElement);
            delay += 200.0;
        }

        // Update hero position on the always-visible map
        updateMapMarker(!firstTime);

        // Create HTML choices from ink choices
        story.currentChoices.forEach(function(choice) {

            var choiceTags = choice.tags || [];
            var customClasses = [];
            var isClickable = true;
            for(var i=0; i<choiceTags.length; i++) {
                var choiceTag = choiceTags[i];
                var splitTag = splitPropertyTag(choiceTag);
                if (splitTag) {
                    splitTag.property = splitTag.property.toUpperCase();
                }

                if(choiceTag.toUpperCase() == "UNCLICKABLE"){
                    isClickable = false;
                }

                if( splitTag && splitTag.property == "CLASS" ) {
                    customClasses.push(splitTag.val);
                }
            }

            var choiceParagraphElement = document.createElement('p');
            choiceParagraphElement.classList.add("choice");

            for(var i=0; i<customClasses.length; i++)
                choiceParagraphElement.classList.add(customClasses[i]);

            if(isClickable){
                choiceParagraphElement.innerHTML = `<a href='#'>${choice.text}</a>`;
            }else{
                choiceParagraphElement.innerHTML = `<span class='unclickable'>${choice.text}</span>`;
            }
            storyContainer.appendChild(choiceParagraphElement);

            // Fade choice in after a short delay
            showAfter(delay, choiceParagraphElement);
            delay += 200.0;

            // Click on choice
            if(isClickable){
                var choiceAnchorEl = choiceParagraphElement.querySelectorAll("a")[0];
                choiceAnchorEl.addEventListener("click", function(event) {

                    event.preventDefault();

                    storyContainer.style.height = contentBottomEdgeY()+"px";

                    removeAll(".choice");

                    markPreviousAsReadAndInsertDivider(choice.text);

                    story.ChooseChoiceIndex(choice.index);

                    savePoint = story.state.toJson();

                    continueStory();
                });
            }
        });

        // Unset storyContainer's height, allowing it to resize itself
        storyContainer.style.height = "";

        if( !firstTime ) {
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

        setVisible(".header", true);
        if (bylineEl) {
            bylineEl.textContent = "Et norsk teksteventyr";
        }

        currentMapKey = "";
        updateMapMarker(false);
        outerScrollContainer.scrollTo(0, 0);

        showNamePrompt();
    }

    // -----------------------------------
    // Various Helper functions
    // -----------------------------------

    function isAnimationEnabled() {
        return window.matchMedia('(prefers-reduced-motion: no-preference)').matches;
    }

    function showAfter(delay, el) {
        if( isAnimationEnabled() ) {
            el.classList.add("hide");
            setTimeout(function() { el.classList.remove("hide") }, delay);
        } else {
            el.classList.remove("hide");
        }
    }

    function scrollDown(previousBottomEdge) {
        var target = previousBottomEdge;

        var limit = outerScrollContainer.scrollHeight - outerScrollContainer.clientHeight;
        if( target > limit ) target = limit;
        if( target < 0 ) target = 0;

        if ( !isAnimationEnabled() ) {
            outerScrollContainer.scrollTo(0, target);
            return;
        }

        var start = outerScrollContainer.scrollTop;

        var dist = target - start;
        var duration = 300 + 300*dist/100;
        var startTime = null;
        function step(time) {
            if( startTime == null ) startTime = time;
            var t = (time-startTime) / duration;
            var lerp = 3*t*t - 2*t*t*t;
            outerScrollContainer.scrollTo(0, (1.0-lerp)*start + lerp*target);
            if( t < 1 ) requestAnimationFrame(step);
        }
        requestAnimationFrame(step);
    }

    function contentBottomEdgeY() {
        var bottomElement = storyContainer.lastElementChild;
        return bottomElement ? bottomElement.offsetTop + bottomElement.offsetHeight : 0;
    }

    function removeAll(selector)
    {
        var allElements = storyContainer.querySelectorAll(selector);
        for(var i=0; i<allElements.length; i++) {
            var el = allElements[i];
            el.parentNode.removeChild(el);
        }
    }

    function setVisible(selector, visible)
    {
        var allElements = storyContainer.querySelectorAll(selector);
        for(var i=0; i<allElements.length; i++) {
            var el = allElements[i];
            if( !visible )
                el.classList.add("invisible");
            else
                el.classList.remove("invisible");
        }
    }

    function splitPropertyTag(tag) {
        var propertySplitIdx = tag.indexOf(":");
        if( propertySplitIdx !== -1 ) {
            var property = tag.substr(0, propertySplitIdx).trim();
            var val = tag.substr(propertySplitIdx+1).trim();
            return {
                property: property,
                val: val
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
        } catch (e) {
            console.debug("Couldn't load save state");
        }
        return false;
    }

    function setupTheme(globalTagTheme) {
        var savedTheme;
        try {
            savedTheme = window.localStorage.getItem('theme');
        } catch (e) {
            console.debug("Couldn't load saved theme");
        }

        var browserDark = window.matchMedia("(prefers-color-scheme: dark)").matches;

        if (savedTheme === "dark"
            || (savedTheme == undefined && globalTagTheme === "dark")
            || (savedTheme == undefined && globalTagTheme == undefined && browserDark))
            document.body.classList.add("dark");
    }

    function setupButtons(hasSave) {

        let rewindEl = document.getElementById("rewind");
        if (rewindEl) rewindEl.addEventListener("click", function(event) {
            removeAll("p");
            removeAll("img");
            removeAll(".turnDivider");
            removeAll(".namePrompt");
            restart();
        });

        let saveEl = document.getElementById("save");
        if (saveEl) saveEl.addEventListener("click", function(event) {
            if (!savePoint) return;
            try {
                window.localStorage.setItem(SAVE_KEY, savePoint);
                document.getElementById("reload").removeAttribute("disabled");
                window.localStorage.setItem('theme', document.body.classList.contains("dark") ? "dark" : "");
            } catch (e) {
                console.warn("Couldn't save state");
            }
        });

        let reloadEl = document.getElementById("reload");
        if (!hasSave) {
            reloadEl.setAttribute("disabled", "disabled");
        }
        reloadEl.addEventListener("click", function(event) {
            if (reloadEl.getAttribute("disabled"))
                return;

            removeAll("p");
            removeAll("img");
            removeAll(".turnDivider");
            removeAll(".namePrompt");
            setVisible(".header", true);
            try {
                let savedState = window.localStorage.getItem(SAVE_KEY);
                if (savedState) story.state.LoadJson(savedState);
            } catch (e) {
                console.debug("Couldn't load save state");
            }
            syncHeroByline();
            continueStory(true);
        });

        let themeSwitchEl = document.getElementById("theme-switch");
        if (themeSwitchEl) themeSwitchEl.addEventListener("click", function(event) {
            document.body.classList.add("switched");
            document.body.classList.toggle("dark");
        });
    }

})(storyContent);
