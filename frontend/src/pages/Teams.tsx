import React from 'react';
import Leagues from './Leagues';

// Teams page reuses the unified Leagues/Teams component with initial tab=teams
const Teams: React.FC = () => {
  return <Leagues initialTab="teams" />;
};

export default Teams;
