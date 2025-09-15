import { Octokit } from '@octokit/rest'

let connectionSettings;

async function getAccessToken() {
  if (connectionSettings && connectionSettings.settings.expires_at && new Date(connectionSettings.settings.expires_at).getTime() > Date.now()) {
    return connectionSettings.settings.access_token;
  }
  
  const hostname = process.env.REPLIT_CONNECTORS_HOSTNAME
  const xReplitToken = process.env.REPL_IDENTITY 
    ? 'repl ' + process.env.REPL_IDENTITY 
    : process.env.WEB_REPL_RENEWAL 
    ? 'depl ' + process.env.WEB_REPL_RENEWAL 
    : null;

  if (!xReplitToken) {
    throw new Error('X_REPLIT_TOKEN not found for repl/depl');
  }

  connectionSettings = await fetch(
    'https://' + hostname + '/api/v2/connection?include_secrets=true&connector_names=github',
    {
      headers: {
        'Accept': 'application/json',
        'X_REPLIT_TOKEN': xReplitToken
      }
    }
  ).then(res => res.json()).then(data => data.items?.[0]);

  const accessToken = connectionSettings?.settings?.access_token || connectionSettings.settings?.oauth?.credentials?.access_token;

  if (!connectionSettings || !accessToken) {
    throw new Error('GitHub not connected');
  }
  return accessToken;
}

// WARNING: Never cache this client.
// Access tokens expire, so a new client must be created each time.
// Always call this function again to get a fresh client.
async function getUncachableGitHubClient() {
  const accessToken = await getAccessToken();
  return new Octokit({ auth: accessToken });
}

async function createRepository() {
  try {
    const octokit = await getUncachableGitHubClient();
    
    // Get authenticated user info
    const { data: user } = await octokit.rest.users.getAuthenticated();
    console.log('Authenticated as:', user.login);
    
    // Create repository
    const repoData = {
      name: 'my-club-history',
      description: 'Community history platform that transforms volunteer uploads into AI-drafted chapters for community review',
      private: false,
      auto_init: false, // Don't auto-initialize since we have existing code
      has_issues: true,
      has_projects: true,
      has_wiki: true
    };
    
    const { data: repo } = await octokit.rest.repos.createForAuthenticatedUser(repoData);
    
    console.log('✅ Repository created successfully!');
    console.log('Repository URL:', repo.html_url);
    console.log('Clone URL:', repo.clone_url);
    console.log('SSH URL:', repo.ssh_url);
    
    return {
      success: true,
      repository: repo,
      url: repo.html_url,
      clone_url: repo.clone_url,
      ssh_url: repo.ssh_url
    };
    
  } catch (error) {
    console.error('❌ Error creating repository:', error.message);
    
    if (error.status === 422) {
      console.error('Repository might already exist. Try using a different name.');
    }
    
    return {
      success: false,
      error: error.message
    };
  }
}

// Run the script
createRepository().then(result => {
  if (result.success) {
    process.exit(0);
  } else {
    process.exit(1);
  }
});