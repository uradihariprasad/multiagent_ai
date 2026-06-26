import { useStore } from '../state.js';
import { Topbar } from './Topbar.js';
import { Top3Cards } from './Top3Cards.js';
import { ChartWorkspace } from './ChartWorkspace.js';
import { RightPane } from './RightPane.js';

export function Dashboard() {
  return (
    <div className="dashboard">
      <Topbar />
      <div className="main-grid">
        <div className="left-pane">
          <Top3Cards />
          <ChartWorkspace />
        </div>
        <RightPane />
      </div>
    </div>
  );
}
