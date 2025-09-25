export default function Debug() {
    return (
      <div>
        <h1>Debug Page</h1>
        <p>If you see this, React is working</p>
        <button onClick={() => alert('Click works')}>Test Button</button>
      </div>
    );
  }