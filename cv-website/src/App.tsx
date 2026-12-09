import { Routes, Route } from 'react-router-dom' 
import HomePage from './pages/HomePage'
import './css/App.css'
import LinkPage from './pages/LinkPage'
import GraphicDesignPage from './pages/GraphicDesignPage'
import ClickSparks from './components/ClickSparks'
import DragSparks from './components/DragSparks'

function App() {
  return (
    <main className="main-contents">
        <Routes>
          <Route path="/" element={<HomePage />}/>
          <Route path="links" element={<LinkPage />} />
          <Route path="graphics" element={<GraphicDesignPage />} />
        </Routes>
        <ClickSparks />
        <DragSparks />
    </main>
  )
}

export default App