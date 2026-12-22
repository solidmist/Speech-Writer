import { Button } from './components/Button/Button'

function App() {
  return (
    <main className="page">
      <header className="page__header">
        <h1 className="text-docs-section">Button</h1>
        <p className="text-body-default page__description">
          Pill button. Primary = black fill (confirm actions). Secondary = outlined (Download,
          Cancel).
        </p>
      </header>

      <div className="page__row">
        <Button variant="primary">Button</Button>
        <Button variant="primary" disabled>
          Button
        </Button>
        <Button variant="secondary">Button</Button>
        <Button variant="secondary" disabled>
          Button
        </Button>
      </div>
    </main>
  )
}

export default App
