// State management
let state = {
    releases: [],
    selectedUpdateIds: new Set(),
    activeFilter: 'ALL',
    lastFetched: '',
    loading: false
};

// DOM Elements
const elements = {
    refreshBtn: document.getElementById('refresh-btn'),
    cacheTime: document.getElementById('cache-time'),
    filtersContainer: document.getElementById('filters-container'),
    timelineContainer: document.getElementById('timeline-container'),
    composerPlaceholder: document.getElementById('composer-placeholder'),
    composerForm: document.getElementById('composer-form'),
    composerTextarea: document.getElementById('composer-textarea'),
    charCounter: document.getElementById('char-counter'),
    tweetBtn: document.getElementById('tweet-btn'),
    clearBtn: document.getElementById('clear-btn'),
    toastContainer: document.getElementById('toast-container')
};

// Initial Setup
document.addEventListener('DOMContentLoaded', () => {
    fetchReleases();
    setupEventListeners();
});

// Setup Event Listeners
function setupEventListeners() {
    // Refresh Button
    elements.refreshBtn.addEventListener('click', () => {
        fetchReleases(true);
    });

    // Clear Selection Button
    elements.clearBtn.addEventListener('click', () => {
        clearSelection();
    });

    // Textarea input (update character counter)
    elements.composerTextarea.addEventListener('input', () => {
        updateCharCount();
    });

    // Tweet Button click
    elements.tweetBtn.addEventListener('click', () => {
        const text = elements.composerTextarea.value;
        const twitterUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
        window.open(twitterUrl, '_blank', 'width=600,height=400,resizable=yes');
        showToast('Opening Twitter composer...', 'success');
    });
}

// Fetch release notes from API
async function fetchReleases(forceRefresh = false) {
    if (state.loading) return;
    
    setLoadingState(true);
    
    try {
        const response = await fetch(`/api/releases?refresh=${forceRefresh}`);
        const result = await response.json();
        
        if (result.success) {
            state.releases = result.data;
            state.lastFetched = result.last_fetched;
            elements.cacheTime.textContent = state.lastFetched;
            
            // Re-render
            renderFilters();
            renderTimeline();
            clearSelection();
            
            if (forceRefresh) {
                showToast('Release notes refreshed successfully!', 'success');
            }
        } else {
            console.error('Failed to fetch:', result.error);
            showToast(`Error: ${result.error}`, 'error');
            renderErrorState(result.error);
        }
    } catch (error) {
        console.error('API Error:', error);
        showToast('Network error while fetching release notes.', 'error');
        renderErrorState(error.message);
    } finally {
        setLoadingState(false);
    }
}

// Toggle loading state
function setLoadingState(isLoading) {
    state.loading = isLoading;
    if (isLoading) {
        elements.refreshBtn.classList.add('loading');
        elements.refreshBtn.disabled = true;
        
        // Show loading spinner in timeline if empty
        if (state.releases.length === 0) {
            elements.timelineContainer.innerHTML = `
                <div class="loading-state">
                    <div class="loader-glow"></div>
                    <div>
                        <h3>Fetching BigQuery Release Notes</h3>
                        <p style="color: var(--text-muted); margin-top: 0.5rem;">Connecting to Google Cloud feed...</p>
                    </div>
                </div>
            `;
        }
    } else {
        elements.refreshBtn.classList.remove('loading');
        elements.refreshBtn.disabled = false;
    }
}

// Render the Filter Chips dynamically
function renderFilters() {
    // Collect all update types
    const types = new Set();
    state.releases.forEach(entry => {
        entry.updates.forEach(up => {
            types.add(up.type.toUpperCase());
        });
    });
    
    const sortedTypes = ['ALL', ...Array.from(types).sort()];
    
    elements.filtersContainer.innerHTML = sortedTypes.map(type => {
        const isActive = state.activeFilter === type;
        return `
            <button class="filter-chip ${isActive ? 'active' : ''}" data-type="${type}">
                ${type}
            </button>
        `;
    }).join('');
    
    // Add click handlers to chips
    document.querySelectorAll('.filter-chip').forEach(chip => {
        chip.addEventListener('click', (e) => {
            const selectedType = e.target.getAttribute('data-type');
            setActiveFilter(selectedType);
        });
    });
}

// Set active filter and redraw timeline
function setActiveFilter(filter) {
    state.activeFilter = filter;
    
    // Update active class on chips
    document.querySelectorAll('.filter-chip').forEach(chip => {
        if (chip.getAttribute('data-type') === filter) {
            chip.classList.add('active');
        } else {
            chip.classList.remove('active');
        }
    });
    
    renderTimeline();
}

// Render the main timeline of release notes
function renderTimeline() {
    if (state.releases.length === 0) {
        elements.timelineContainer.innerHTML = `
            <div class="empty-state">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
                <h3>No Release Notes Found</h3>
                <p>Could not load the Google Cloud release notes stream.</p>
            </div>
        `;
        return;
    }
    
    let renderedCount = 0;
    let html = '';
    
    state.releases.forEach(entry => {
        // Filter updates based on active filter
        const filteredUpdates = entry.updates.filter(up => {
            if (state.activeFilter === 'ALL') return true;
            return up.type.toUpperCase() === state.activeFilter;
        });
        
        if (filteredUpdates.length === 0) return; // Hide this date group if no updates match filter
        
        renderedCount++;
        
        // Map updates to cards
        const updatesHtml = filteredUpdates.map(up => {
            const isSelected = state.selectedUpdateIds.has(up.id);
            const statusClass = `status-${up.type.toLowerCase()}-color`;
            
            return `
                <div class="update-card ${isSelected ? 'selected' : ''} ${statusClass}" data-id="${up.id}">
                    <div class="card-checkbox">
                        <svg viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"></polyline></svg>
                    </div>
                    <div class="card-content-wrapper">
                        <div class="card-header-row">
                            <span class="status-badge" style="--status-color: var(--status-${up.type.toLowerCase()}, var(--status-other))">
                                ${up.type}
                            </span>
                        </div>
                        <div class="card-body">
                            ${up.html}
                        </div>
                    </div>
                </div>
            `;
        }).join('');
        
        html += `
            <div class="day-group">
                <div class="day-header">
                    <div class="day-title">
                        ${entry.date}
                        <span class="day-badge">${filteredUpdates.length} update${filteredUpdates.length > 1 ? 's' : ''}</span>
                    </div>
                    ${entry.link ? `<a href="${entry.link}" target="_blank" class="day-link">View Docs <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg></a>` : ''}
                </div>
                <div class="update-list">
                    ${updatesHtml}
                </div>
            </div>
        `;
    });
    
    if (renderedCount === 0) {
        elements.timelineContainer.innerHTML = `
            <div class="empty-state">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="12" cy="12" r="10"/><path d="M8 12h8" stroke-width="2" stroke-linecap="round"/></svg>
                <h3>No Matching Updates</h3>
                <p>No updates found matching the filter type "${state.activeFilter}".</p>
            </div>
        `;
    } else {
        elements.timelineContainer.innerHTML = html;
        
        // Add click events to cards
        document.querySelectorAll('.update-card').forEach(card => {
            card.addEventListener('click', (e) => {
                // If the user clicked on an anchor link inside the card, don't trigger selection
                if (e.target.tagName === 'A' || e.target.closest('a')) {
                    return;
                }
                const updateId = card.getAttribute('data-id');
                toggleUpdateSelection(updateId);
            });
        });
    }
}

// Render error state inside timeline
function renderErrorState(message) {
    elements.timelineContainer.innerHTML = `
        <div class="empty-state" style="border-color: rgba(239, 68, 68, 0.2)">
            <svg viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
            <h3 style="color: var(--status-deprecated);">Error Loading Release Notes</h3>
            <p style="max-width: 400px; margin-top: 0.5rem;">${message || 'Please check your connection and try again.'}</p>
            <button class="btn btn-primary" onclick="fetchReleases(true)" style="margin-top: 1rem;">Try Again</button>
        </div>
    `;
}

// Selection handling
function toggleUpdateSelection(id) {
    if (state.selectedUpdateIds.has(id)) {
        state.selectedUpdateIds.delete(id);
    } else {
        state.selectedUpdateIds.add(id);
    }
    
    // Toggle class visually
    const cardElement = document.querySelector(`.update-card[data-id="${id}"]`);
    if (cardElement) {
        cardElement.classList.toggle('selected');
    }
    
    // Update the composer
    updateComposer();
}

function clearSelection() {
    state.selectedUpdateIds.clear();
    document.querySelectorAll('.update-card.selected').forEach(c => c.classList.remove('selected'));
    updateComposer();
}

// Find update details from ID
function findUpdateById(id) {
    for (let entry of state.releases) {
        for (let up of entry.updates) {
            if (up.id === id) {
                return { entry, update: up };
            }
        }
    }
    return null;
}

// Update the Tweet Composer panel based on selected cards
function updateComposer() {
    if (state.selectedUpdateIds.size === 0) {
        elements.composerPlaceholder.style.display = 'flex';
        elements.composerForm.classList.remove('active');
        return;
    }
    
    elements.composerPlaceholder.style.display = 'none';
    elements.composerForm.classList.add('active');
    
    // Compose Default Tweet text
    let tweetText = 'Google Cloud #BigQuery Update 🚀\n\n';
    
    const sortedSelected = Array.from(state.selectedUpdateIds).map(id => findUpdateById(id)).filter(x => x !== null);
    
    // Sort selected updates by date (newest first)
    sortedSelected.sort((a, b) => new Date(b.entry.updated) - new Date(a.entry.updated));
    
    sortedSelected.forEach((item, index) => {
        let cleanText = item.update.text;
        
        // Clean up double newlines, clean white spaces
        cleanText = cleanText.replace(/\s+/g, ' ').trim();
        
        // Truncate individual update text if too long to fit nicely
        const maxLen = 120;
        if (cleanText.length > maxLen) {
            cleanText = cleanText.substring(0, maxLen) + '...';
        }
        
        tweetText += `• [${item.update.type}] ${cleanText}\n`;
    });
    
    // Add link of the first entry as reference
    if (sortedSelected.length > 0 && sortedSelected[0].entry.link) {
        tweetText += `\nRead more: ${sortedSelected[0].entry.link}`;
    } else {
        tweetText += `\nRead more: https://cloud.google.com/bigquery/docs/release-notes`;
    }
    
    elements.composerTextarea.value = tweetText;
    updateCharCount();
}

// Update character counter
function updateCharCount() {
    const text = elements.composerTextarea.value;
    const len = text.length;
    elements.charCounter.textContent = `${len}/280`;
    
    elements.charCounter.classList.remove('warning', 'danger');
    if (len > 280) {
        elements.charCounter.classList.add('danger');
        elements.tweetBtn.disabled = false; // Twitter allows longer tweets now, but warning helps
    } else if (len > 240) {
        elements.charCounter.classList.add('warning');
    }
}

// Toast Notifications
function showToast(message, type = 'success') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    const icon = type === 'success' ? '✓' : '✗';
    toast.innerHTML = `
        <span class="toast-icon">${icon}</span>
        <span>${message}</span>
    `;
    
    elements.toastContainer.appendChild(toast);
    
    // Trigger transition
    setTimeout(() => {
        toast.classList.add('show');
    }, 10);
    
    // Remove after 3.5s
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => {
            toast.remove();
        }, 300);
    }, 3500);
}
