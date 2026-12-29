import React from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import Library from './pages/Library.jsx'
import Quiz from './pages/Quiz.jsx'
import Host from './pages/Host.jsx'
import { JoinCode, Play } from './pages/Play.jsx'
import { configured } from './supabase.js'
import Admin from './pages/Admin.jsx'
import Editor from './pages/Editor.jsx'
import './style.css'

// Safari sur iPhone n'applique l'état « enfoncé » que si la page écoute le toucher
document.addEventListener('touchstart', () => {}, { passive: true })
import { SoundButton } from './components.jsx'

createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <header><Link to="/">🎉 Fouquiz</Link><SoundButton /></header>
    <main>
      {configured ? (
        <Routes>
          <Route path="/" element={<Library />} />
          <Route path="/quiz/:id" element={<Quiz />} />
          <Route path="/host/:code" element={<Host />} />
          <Route path="/play" element={<JoinCode />} />
          <Route path="/play/:code" element={<Play />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/admin/quiz/:id" element={<Editor />} />
          <Route path="*" element={<Library />} />
        </Routes>
      ) : (
        <p className="card">Variables <code>VITE_SUPABASE_URL</code> et <code>VITE_SUPABASE_ANON_KEY</code> manquantes (voir le README).</p>
      )}
    </main>
  </BrowserRouter>,
)
