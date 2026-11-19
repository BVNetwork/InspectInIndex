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
            '<button id="iiiIndexButton" type="button"></button>' +
            '<button data-dojo-attach-point="deleteButton" id="iiiDeleteButton" type="button"></button>' +
            '</div> <pre data-dojo-attach-point="findresult">Loading...</pre></div>',
        store: null,
        indexButton: null,
        _version: null,
        postCreate: function () {
            this.inherited(arguments);
            this.toolbar = new StandardToolbar();
            this.toolbar.placeAt(this.toolbarArea, "first");
            this.store = dependency.resolve('epi.storeregistry').get('inspectinindexstore');
        },
        id: null,
        updateView: function (data, context) {
            this.findresult.innerHTML = "Loading...";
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
                                that.findresult.innerHTML = 'Deleted from index.';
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
                    that.findresult.innerHTML = "Indexing...";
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
                //// Replace tabs with spaces.
                targetNode.innerHTML = json.stringify(data.source, null, 4);
                dijit.byId("iiiDeleteButton").set("disabled", false);

                indexBtn.set("disabled", false);
                indexBtn.set("label", "Reindex");
            } else {
                indexBtn.set("disabled", false);
                indexBtn.set("label", "Index");
                targetNode.innerHTML = "Content was not found in index.";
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
            // Let the user retry indexing after a failed call.
            var indexBtn = dijit.byId("iiiIndexButton");
            if (indexBtn) {
                indexBtn.set("disabled", false);
            }
            this.findresult.textContent = "An unexpected error occurred: " + (error && error.message ? error.message : error);
        }

    });
});