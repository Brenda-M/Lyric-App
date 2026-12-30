const form = document.getElementById('form');
const search = document.getElementById('searchMusic');
const result = document.getElementById('result');
const more = document.getElementById('more');
const loader = document.getElementById('loader');
const error = document.getElementById('error');

const apiURL = 'https://api.lyrics.ovh';
const MAX_SEARCH_LENGTH = 100;
const DEBOUNCE_DELAY = 300;
const MAX_HISTORY = 5;

let debounceTimer;
let currentAbortController = null;
let searchHistory = JSON.parse(localStorage.getItem('searchHistory')) || [];

// Sanitize HTML to prevent XSS attacks
function sanitizeHTML(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function toggleLoader(show) {
  loader.style.display = show ? 'block' : 'none';
}

function displayError(message) {
  error.innerHTML = `<p style="color: #d32f2f; padding: 10px; background: #ffebee; border-radius: 4px; margin: 0;">⚠️ ${sanitizeHTML(message)}</p>`;
  error.style.opacity = '1';

  setTimeout(() => {
    error.style.opacity = '0';
    error.style.transition = 'opacity 0.3s ease';
    setTimeout(() => {
      error.innerHTML = '';
      error.style.opacity = '1';
    }, 300);
  }, 5000);
}

function displaySuccess(message) {
  error.innerHTML = `<p style="color: #388e3c; padding: 10px; background: #e8f5e9; border-radius: 4px; margin: 0;">✓ ${sanitizeHTML(message)}</p>`;
  error.style.opacity = '1';

  setTimeout(() => {
    error.style.opacity = '0';
    error.style.transition = 'opacity 0.3s ease';
    setTimeout(() => {
      error.innerHTML = '';
      error.style.opacity = '1';
    }, 300);
  }, 3000);
}

function validateSearchTerm(term) {
  if (!term || term.trim().length === 0) {
    return { valid: false, message: 'Please enter a search term' };
  }

  if (term.length > MAX_SEARCH_LENGTH) {
    return { valid: false, message: `Search term must be ${MAX_SEARCH_LENGTH} characters or less` };
  }

  if (term.length < 2) {
    return { valid: false, message: 'Search term must be at least 2 characters' };
  }

  return { valid: true };
}

function saveToHistory(term) {
  term = term.trim();
  searchHistory = searchHistory.filter(item => item !== term);
  searchHistory.unshift(term);
  searchHistory = searchHistory.slice(0, MAX_HISTORY);
  localStorage.setItem('searchHistory', JSON.stringify(searchHistory));
}

function cancelPreviousRequest() {
  if (currentAbortController) {
    currentAbortController.abort();
  }
  currentAbortController = new AbortController();
}

function searchSongs(term) {
  term = term.trim();
  const validation = validateSearchTerm(term);

  if (!validation.valid) {
    displayError(validation.message);
    return;
  }

  cancelPreviousRequest();
  toggleLoader(true);

  fetch(`${apiURL}/suggest/${encodeURIComponent(term)}`, {
    signal: currentAbortController.signal
  })
    .then(res => {
      if (!res.ok) {
        throw new Error(`Server error: ${res.status}`);
      }
      return res.json();
    })
    .then(data => {
      if (!data.data || data.data.length === 0) {
        result.innerHTML = `<div style="text-align: center; padding: 40px; color: #666;">
          <p style="font-size: 18px;">🎵 No songs found for "${sanitizeHTML(term)}"</p>
          <p style="font-size: 14px;">Try searching for another artist or song title</p>
        </div>`;
        more.innerHTML = '';
      } else {
        showData(data);
        saveToHistory(term);
        displaySuccess(`Found ${data.data.length} songs for "${sanitizeHTML(term)}"`);
      }
    })
    .catch(err => {
      if (err.name !== 'AbortError') {
        displayError('Failed to fetch songs. Please try again or check your connection.');
        console.error('Search error:', err);
      }
    })
    .finally(() => toggleLoader(false));
}

function showData(data) {
  if (!data.data || data.data.length === 0) {
    result.innerHTML = '<p style="text-align: center; color: #999;">No results found</p>';
    return;
  }

  const songsList = data.data
    .map((song) => {
      const artistName = sanitizeHTML(song.artist.name);
      const songTitle = sanitizeHTML(song.title);

      return `<li>
        <span><strong>${artistName}</strong> - ${songTitle}</span>
        <button class="btn" data-artist="${artistName}" data-songtitle="${songTitle}">Get Lyrics</button>
      </li>`;
    })
    .join('');

  result.innerHTML = `<ul class="songs">${songsList}</ul>`;

  more.innerHTML = '';
  if (data.prev || data.next) {
    if (data.prev) {
      more.innerHTML += `<button class="btn" onclick="getMoreSongs('${sanitizeHTML(data.prev)}')">← Prev</button>`;
    }
    if (data.next) {
      more.innerHTML += `<button class="btn" onclick="getMoreSongs('${sanitizeHTML(data.next)}')">Next →</button>`;
    }
  }
}

function getMoreSongs(url) {
  if (!url) return;

  cancelPreviousRequest();
  toggleLoader(true);

  // Extract the base URL and parameters
  try {
    const urlObj = new URL(url);
    const params = new URLSearchParams(urlObj.search);
    const searchTerm = params.get('q');
    const index = params.get('index') || 0;

    // If we can extract search parameters, use direct API call
    if (searchTerm) {
      fetch(`${apiURL}/suggest/${encodeURIComponent(searchTerm)}?limit=15&index=${index}`, {
        signal: currentAbortController.signal
      })
        .then(res => {
          if (!res.ok) {
            throw new Error(`Server error: ${res.status}`);
          }
          return res.json();
        })
        .then(data => showData(data))
        .catch(err => {
          if (err.name !== 'AbortError') {
            displayError('Failed to load more songs. Please try again.');
            console.error('Pagination error:', err);
          }
        })
        .finally(() => toggleLoader(false));
    } else {
      throw new Error('Invalid pagination URL');
    }
  } catch (err) {
    displayError('Failed to load more songs. Please search again.');
    console.error('Pagination parsing error:', err);
    toggleLoader(false);
  }
}

function getLyrics(artist, songTitle) {
  if (!artist || !songTitle) {
    displayError('Invalid song information');
    return;
  }

  cancelPreviousRequest();
  toggleLoader(true);

  fetch(`${apiURL}/v1/${encodeURIComponent(artist)}/${encodeURIComponent(songTitle)}`, {
    signal: currentAbortController.signal
  })
    .then(res => {
      if (!res.ok) {
        throw new Error('Song lyrics not found');
      }
      return res.json();
    })
    .then(data => {
      if (!data.lyrics) {
        displayError('Lyrics not available for this song');
        return;
      }

      const lyrics = sanitizeHTML(data.lyrics).replace(/(\r\n|\r|\n)/g, '<br>');
      const artistName = sanitizeHTML(artist);
      const title = sanitizeHTML(songTitle);

      result.innerHTML = `<div style="text-align: center;">
        <h2><strong>${artistName}</strong> - ${title}</h2>
        <hr style="border: none; border-top: 2px solid #ddd; margin: 20px 0;">
        <span style="white-space: pre-wrap; text-align: left; display: inline-block;">${lyrics}</span>
      </div>`;
      more.innerHTML = '';
      displaySuccess('Lyrics loaded successfully');
    })
    .catch(err => {
      if (err.name !== 'AbortError') {
        displayError('Could not find lyrics. Try another song or artist.');
        console.error('Lyrics error:', err);
      }
    })
    .finally(() => toggleLoader(false));
}

// Real-time search on input with debouncing
search.addEventListener('input', (e) => {
  clearTimeout(debounceTimer);
  const searchTerm = e.target.value.trim();

  // Clear results and errors if search is empty
  if (searchTerm.length === 0) {
    result.innerHTML = '<p>Results will be displayed here</p>';
    error.innerHTML = '';
    more.innerHTML = '';
    return;
  }

  // Show shorter debounce for better UX (100ms instead of 300ms)
  debounceTimer = setTimeout(() => {
    if (searchTerm.length >= 2) {
      searchSongs(searchTerm);
    } else if (searchTerm.length > 0) {
      displayError('Type at least 2 characters to search');
    }
  }, 100);
});

// Search on form submit
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const searchTerm = search.value.trim();

  if (searchTerm) {
    searchSongs(searchTerm);
    form.reset();
  }
});

// Handle Get Lyrics button clicks
result.addEventListener('click', (e) => {
  const clickedEl = e.target;

  if (clickedEl.tagName === 'BUTTON' && clickedEl.classList.contains('btn')) {
    const artist = clickedEl.getAttribute('data-artist');
    const songTitle = clickedEl.getAttribute('data-songtitle');

    if (artist && songTitle) {
      getLyrics(artist, songTitle);
    }
  }
});
