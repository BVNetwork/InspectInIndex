define([
    "dojo",
    "dojo/parser",
    "dojo/_base/declare",
    "dojo/json",

    "dijit",
    "dijit/_WidgetBase",
    "dijit/_TemplatedMixin",
    "dijit/form/Button",

    "epi-cms/_ContentContextMixin",
    "epi-cms/contentediting/StandardToolbar",
    "epi/dependency"
],

function (
    dojo,
    parser,
    declare,
    json,

    dijit,
    _WidgetBase,
    _TemplatedMixin,
    Button,

    _ContentContextMixin,
    StandardToolbar,
    dependency
) {

    return declare([_WidgetBase, _TemplatedMixin, _ContentContextMixin], {
        templateString: '<div class="iii-inspectindexview"><div class="epi-localToolbar epi-viewHeaderContainer" data-dojo-attach-point="toolbarArea"/></div>' +
            '<div class="iii-findcontentView"><div class="iii-ButtonRow">' +
            // Left: actions that change the index.
            '<div class="iii-ButtonGroup">' +
            '<button id="iiiIndexButton" type="button"></button>' +
            '<button data-dojo-attach-point="deleteButton" id="iiiDeleteButton" type="button"></button>' +
            '<span class="iii-Status" data-dojo-attach-point="statusNode"></span>' +
            '</div>' +
            // Right: controls that only change what the view shows.
            '<div class="iii-ButtonGroup">' +
            '<label class="iii-ShowAll"><input type="checkbox" data-dojo-attach-point="showAllCheckbox" /> Show all data</label>' +
            '<button data-dojo-attach-point="copyButtonNode" type="button"></button>' +
            '</div>' +
            '</div> <pre data-dojo-attach-point="findresult">Loading...</pre></div>',
        store: null,
        indexButton: null,
        _version: null,
        // The indexed document as returned by the store, kept so the view can switch filtering without a reload.
        _source: null,
        // Type metadata the Find serializer adds to every object. Hidden unless "Show all data" is checked.
        _noiseKeys: { "___types": true, "$type": true },
        _showAllStorageKey: "iii-showAllData",
        postCreate: function () {
            this.inherited(arguments);
            this.toolbar = new StandardToolbar();
            this.toolbar.placeAt(this.toolbarArea, "first");
            this.store = dependency.resolve('epi.storeregistry').get('inspectinindexstore');

            var that = this;
            this.showAllCheckbox.checked = this._readShowAll();
            this.showAllCheckbox.addEventListener("change", function () {
                that._writeShowAll(that.showAllCheckbox.checked);
                if (that._source) {
                    that._renderSource();
                }
            });

            this.copyButton = new Button({
                label: "Copy JSON",
                disabled: true,
                iconClass: "epi-iconCopy",
                onClick: function () {
                    that._copyToClipboard();
                }
            }, this.copyButtonNode);
        },
        id: null,
        updateView: function (data, context) {
            this._setSource(null);
            this.findresult.textContent = "Loading...";
            this.id = context.id;
            this.toolbar.update({
                currentContext: context,
                viewConfigurations: {
                    availableViews: data.availableViews,
                    viewName: data.viewName
                }
            });
            var that = this;

            // refresh() bypasses the store cache, so the view always shows the current index state.
            dojo.when(that.store.refresh(context.id), function (indexId) {
                that._populate(indexId);
            }, function (error) {
                that._showError(error);
            });
            Button({
                label: "Delete",
                disabled: true,
                class: "epi-danger",
                iconClass: "epi-iconTrash epi-icon--inverted",
                onClick: function () {
                    that._setButtonsDisabled(true);
                    dojo.when(that.store.remove(that.id), function () {
                        that._waitForIndex("Deleted. Waiting for Search & Navigation to remove it",
                            function (data) { return !(data && data.found); },
                            function () {
                                // A re-created document can start again at version 1.
                                that._version = null;
                                that._setSource(null);
                                that._setStatus("Not in index");
                                that.findresult.textContent = 'Deleted from index.';
                                dijit.byId("iiiDeleteButton").set("disabled", true);
                                dijit.byId("iiiIndexButton").set("disabled", false);
                                dijit.byId("iiiIndexButton").set("label", "Index");
                            });
                    }, function (error) {
                        that._showError(error);
                    });
                }
            },
            "iiiDeleteButton");

            Button({
                label: "Index",
                disabled: true,
                class: "epi-primary",
                iconClass: "epi-iconReload epi-icon--inverted",
                onClick: function () {
                    // A reindex is visible once the document's version has increased.
                    var previousVersion = that._version;
                    var isUpdated = function (data) {
                        return data && data.found && (previousVersion == null || data.version > previousVersion);
                    };
                    that._setButtonsDisabled(true);
                    that._setSource(null);
                    that.findresult.textContent = "Indexing...";
                    dojo.when(that.store.put({
                        "reference": that.id
                    }), function (data) {
                        if (isUpdated(data)) {
                            that._populate(data);
                            return;
                        }
                        that._waitForIndex("Indexed. Waiting for Search & Navigation to update", isUpdated, function (data) {
                            that._populate(data);
                        });
                    }, function (error) {
                        that._showError(error);
                    });
                }
            },
            "iiiIndexButton");
        },

        _populate: function (data) {
            var targetNode = this.findresult;
            var indexBtn = dijit.byId("iiiIndexButton");

            // The store returns the indexed document itself: { found: bool, version: number, source: {...} }
            this._version = data && data.found ? data.version : null;
            if (data && data.found) {
                this._setSource(data.source);
                this._setIndexedStatus(data.source, data.version);
                dijit.byId("iiiDeleteButton").set("disabled", false);

                indexBtn.set("disabled", false);
                indexBtn.set("label", "Reindex");
            } else {
                indexBtn.set("disabled", false);
                indexBtn.set("label", "Index");
                this._setSource(null);
                this._setStatus("Not in index");
                targetNode.textContent = "Content was not found in index.";
            }
        },

        // Clearing the source also clears the status, so it never describes a document that isn't shown.
        _setSource: function (source) {
            this._source = source || null;
            this.copyButton.set("disabled", !this._source);
            if (this._source) {
                this._renderSource();
            } else {
                this._setStatus("");
            }
        },

        _setStatus: function (text, title) {
            this.statusNode.textContent = text;
            this.statusNode.title = title || "";
        },

        // GetTimestamp is set by Optimizely when it builds the document, just before sending it to
        // Search & Navigation. It changes on every index, so it also shows when a reindex has landed.
        _setIndexedStatus: function (source, version) {
            var versionText = version != null ? "Version " + version + " in Search & Navigation." : "";
            var timestamp = source && source["GetTimestamp$$date"];
            var date = timestamp ? new Date(timestamp) : null;
            if (!date || isNaN(date.getTime())) {
                this._setStatus("In index", versionText);
                return;
            }
            var formatted = this._formatDate(date);
            var relative = this._formatRelative(date);
            this._setStatus("Indexed " + formatted + (relative ? " (" + relative + ")" : ""),
                "Sent to Search & Navigation by Optimizely at " + date.toISOString() + ". " + versionText);
        },

        _formatDate: function (date) {
            try {
                return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
            } catch (e) {
                return date.toLocaleString();
            }
        },

        _formatRelative: function (date) {
            if (typeof Intl === "undefined" || !Intl.RelativeTimeFormat) {
                return "";
            }
            var seconds = Math.round((date.getTime() - Date.now()) / 1000);
            var units = [["year", 31536000], ["month", 2592000], ["day", 86400], ["hour", 3600], ["minute", 60]];
            var format = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
            for (var i = 0; i < units.length; i++) {
                if (Math.abs(seconds) >= units[i][1]) {
                    return format.format(Math.round(seconds / units[i][1]), units[i][0]);
                }
            }
            return "just now";
        },

        _renderSource: function () {
            // textContent, not innerHTML: indexed values can contain HTML (XhtmlString), which must show as text.
            this.findresult.textContent = this._getSourceJson();
        },

        // The document as shown: filtered unless "Show all data" is checked.
        _getSourceJson: function () {
            var source = this.showAllCheckbox.checked ? this._source : this._removeNoise(this._source);
            return json.stringify(source, null, 4);
        },

        _removeNoise: function (value) {
            if (Array.isArray(value)) {
                return value.map(this._removeNoise, this);
            }
            if (value === null || typeof value !== "object") {
                return value;
            }
            var result = {};
            for (var key in value) {
                if (Object.prototype.hasOwnProperty.call(value, key) && !this._noiseKeys[key]) {
                    result[key] = this._removeNoise(value[key]);
                }
            }
            return result;
        },

        _copyToClipboard: function () {
            if (!this._source) {
                return;
            }
            var text = this._getSourceJson();
            var button = this.copyButton;
            var showResult = function (label) {
                button.set("label", label);
                setTimeout(function () { button.set("label", "Copy JSON"); }, 2000);
            };

            // Fallback for sites on plain http, where navigator.clipboard is not available.
            var copyWithTextarea = function (value) {
                var textarea = document.createElement("textarea");
                textarea.value = value;
                textarea.setAttribute("readonly", "");
                textarea.style.position = "fixed";
                textarea.style.left = "-9999px";
                document.body.appendChild(textarea);
                textarea.select();
                var copied = false;
                try {
                    copied = document.execCommand("copy");
                } catch (e) {
                    copied = false;
                }
                document.body.removeChild(textarea);
                return copied;
            };

            if (navigator.clipboard && window.isSecureContext) {
                navigator.clipboard.writeText(text).then(function () {
                    showResult("Copied");
                }, function () {
                    showResult(copyWithTextarea(text) ? "Copied" : "Copy failed");
                });
            } else {
                showResult(copyWithTextarea(text) ? "Copied" : "Copy failed");
            }
        },

        // localStorage can be blocked; then the filtered view is used and the choice isn't remembered.
        _readShowAll: function () {
            try {
                return window.localStorage.getItem(this._showAllStorageKey) === "true";
            } catch (e) {
                return false;
            }
        },

        _writeShowAll: function (value) {
            try {
                window.localStorage.setItem(this._showAllStorageKey, value ? "true" : "false");
            } catch (e) {
                // Ignore.
            }
        },

        // Search & Navigation can take up to a minute before an index or delete is visible.
        // Poll the store until isDone(data) is true, then call onDone(data).
        _waitForIndex: function (message, isDone, onDone) {
            var that = this;
            var id = this.id;
            var started = Date.now();
            var interval = 3000;
            var timeout = 90000;

            var poll = function () {
                // Stop if the editor has moved on to other content.
                if (that.id !== id) {
                    return;
                }
                var seconds = Math.round((Date.now() - started) / 1000);
                that._setSource(null);
                that.findresult.textContent = message + " (" + seconds + " s)...";

                dojo.when(that.store.refresh(id), function (data) {
                    if (that.id !== id) {
                        return;
                    }
                    if (isDone(data)) {
                        onDone(data);
                    } else if (Date.now() - started >= timeout) {
                        that._populate(data);
                        var note = document.createTextNode("Search & Navigation has not updated yet. Reload the view to check again.\n\n");
                        that.findresult.insertBefore(note, that.findresult.firstChild);
                    } else {
                        setTimeout(poll, interval);
                    }
                }, function (error) {
                    that._showError(error);
                });
            };

            setTimeout(poll, interval);
        },

        _setButtonsDisabled: function (disabled) {
            dijit.byId("iiiIndexButton").set("disabled", disabled);
            dijit.byId("iiiDeleteButton").set("disabled", disabled);
        },

        _showError: function (error) {
            this._setSource(null);
            // Let the user retry indexing after a failed call.
            var indexBtn = dijit.byId("iiiIndexButton");
            if (indexBtn) {
                indexBtn.set("disabled", false);
            }
            this.findresult.textContent = "An unexpected error occurred: " + (error && error.message ? error.message : error);
        }

    });
});