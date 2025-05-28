const { useState, useEffect, useMemo, useCallback } = React;

const room = new WebsimSocket();

const FEED_OPTIONS = [
    { value: "hot", label: "Hot" },
    { value: "new", label: "Newest" },
    { value: "top", label: "Top" },
    { value: "engaging", label: "Engaging" },
    { value: "viral", label: "Viral" },
    { value: "multiplayer_active_sessions", label: "Multiplayer" },
    { value: "most_replayed", label: "Most Replayed" },
];
const DEFAULT_FEED = "hot";
const PROJECT_INSIGHT_COLLECTION = 'project_insight_v2'; // Incremented version due to schema changes
const INSIGHT_VOTE_COLLECTION = 'insight_vote_v2'; // Incremented version

function UserDisplay({ username }) {
    if (!username) return null;
    return (
        <div className="user-info">
            <img src={`https://images.websim.com/avatar/${username}`} alt={username} />
            <a href={`https://websim.com/@${username}`} target="_blank" rel="noopener noreferrer">
                @{username}
            </a>
        </div>
    );
}

function App() {
    const [projects, setProjects] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [selectedFeed, setSelectedFeed] = useState(DEFAULT_FEED);
    const [selectedProject, setSelectedProject] = useState(null); // For modal
    const [currentUser, setCurrentUser] = useState(null);

    const allInsights = useMemo(() => room.collection(PROJECT_INSIGHT_COLLECTION).getList().sort((a, b) => new Date(b.created_at) - new Date(a.created_at)), [room.collection(PROJECT_INSIGHT_COLLECTION).getList()]);
    const allVotes = useMemo(() => room.collection(INSIGHT_VOTE_COLLECTION).getList(), [room.collection(INSIGHT_VOTE_COLLECTION).getList()]);
    
    useEffect(() => {
        const insightUnsubscribe = room.collection(PROJECT_INSIGHT_COLLECTION).subscribe(() => {}); // Keep data fresh
        const voteUnsubscribe = room.collection(INSIGHT_VOTE_COLLECTION).subscribe(() => {}); // Keep data fresh
        
        let timeoutId;
        const attemptFetchCurrentUser = async () => {
            if (window.websim && typeof window.websim.getUser === 'function') {
                try {
                    const user = await window.websim.getUser();
                    setCurrentUser(user);
                } catch (err) {
                    console.error("Error fetching current user with window.websim.getUser():", err);
                    // Potentially set an error state here for the user fetching
                }
            } else {
                console.warn("window.websim.getUser is not available. Retrying in 200ms.");
                timeoutId = setTimeout(attemptFetchCurrentUser, 200); // Retry after a short delay
            }
        };

        attemptFetchCurrentUser();

        return () => {
            if (timeoutId) {
                clearTimeout(timeoutId);
            }
            // It's good practice to unsubscribe when the component unmounts,
            // though for these simple (() => {}) callbacks it might not be strictly necessary
            // if they don't close over component state that could cause issues.
            // However, the WebsimSocket documentation shows:
            // const unsubscribe = room.collection('post').subscribe(...); unsubscribe();
            // So, calling the returned function is the correct way.
            if (typeof insightUnsubscribe === 'function') insightUnsubscribe();
            if (typeof voteUnsubscribe === 'function') voteUnsubscribe();
        };
    }, []);

    useEffect(() => {
        const fetchProjects = async () => {
            setLoading(true);
            setError(null);
            try {
                const response = await fetch(`/api/v1/feed/trending?feed=${selectedFeed}&limit=24`);
                if (!response.ok) {
                    throw new Error(`HTTP error! status: ${response.status}`);
                }
                const data = await response.json();
                setProjects(data.feed.data || []);
            } catch (e) {
                setError(e.message);
                setProjects([]);
            } finally {
                setLoading(false);
            }
        };
        fetchProjects();
    }, [selectedFeed]);

    const openModalWithProject = (project) => {
        setSelectedProject(project);
    };

    const closeModal = () => {
        setSelectedProject(null);
    };

    return (
        <div className="container">
            <header>
                <h1>Project Connections Analyzer</h1>
            </header>

            <div className="feed-controls">
                <label htmlFor="feed-select">Select Feed:</label>
                <select id="feed-select" value={selectedFeed} onChange={e => setSelectedFeed(e.target.value)}>
                    {FEED_OPTIONS.map(opt => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                </select>
            </div>

            {loading && <div className="loading-spinner" role="status" aria-busy="true">Loading projects...</div>}
            {error && <div className="error-message" role="alert">Error fetching projects: {error}</div>}
            
            {!loading && !error && projects.length === 0 && <p>No projects found in this feed.</p>}

            <div className="project-grid">
                {projects.map(p => (
                    <ProjectCard 
                        key={p.project.id} 
                        projectData={p} 
                        onOpenInsights={() => openModalWithProject(p)}
                        insights={allInsights.filter(insight => insight.projectId === p.project.id)}
                        votes={allVotes}
                    />
                ))}
            </div>

            {selectedProject && (
                <InsightModal 
                    projectData={selectedProject} 
                    onClose={closeModal}
                    insights={allInsights.filter(insight => insight.projectId === selectedProject.project.id)}
                    allInsights={allInsights}
                    votes={allVotes}
                    currentUser={currentUser}
                />
            )}
        </div>
    );
}

function ProjectCard({ projectData, onOpenInsights, insights, votes }) {
    const { project, project_revision, site } = projectData;
    const projectInsight = insights.length > 0 ? insights[0] : null; // Assuming one insight per project for now

    let score = 0;
    if (projectInsight) {
        const insightVotes = votes.filter(v => v.projectInsightId === projectInsight.id);
        score = insightVotes.reduce((acc, vote) => acc + (vote.vote === 'up' ? 1 : -1), 0);
    }
    
    const thumbnailUrl = site?.id ? `https://images.websim.com/v1/site/${site.id}/600` : 'https://via.placeholder.com/300x200?text=No+Preview';
    const projectUrl = site?.link_url || `https://websim.com/p/${project.id}`;

    return (
        <article className="project-card">
            <a href={projectUrl} target="_blank" rel="noopener noreferrer">
                <img src={thumbnailUrl} alt={project.title || 'Project thumbnail'} className="thumbnail" />
                <h3>{project.title || 'Untitled Project'}</h3>
            </a>
            {project.created_by && (
                 <div className="creator">
                    <UserDisplay username={project.created_by.username} />
                </div>
            )}
            <p>{project.description?.substring(0, 100) || 'No description available.'}{project.description?.length > 100 ? '...' : ''}</p>
            {projectInsight && (
                <div className="stats">
                    <span>Analysis Score: {score}</span>
                </div>
            )}
            <button onClick={onOpenInsights}>
                {projectInsight ? 'View Insights & Connections' : 'Generate Insights'}
            </button>
        </article>
    );
}

function InsightModal({ projectData, onClose, insights, allInsights, votes, currentUser }) {
    const { project, project_revision, site } = projectData;
    const [isLoadingAnalysis, setIsLoadingAnalysis] = useState(false);
    const [analysisError, setAnalysisError] = useState(null);
    
    // Find existing insight or prepare for new one
    let projectInsight = insights.length > 0 ? insights[0] : null;

    const handleGenerateInsights = async () => {
        if (!currentUser) {
            alert("Please log in to generate insights."); // Or handle more gracefully
            return;
        }
        setIsLoadingAnalysis(true);
        setAnalysisError(null);
        try {
            const llmPrompt = `Analyze the provided project information. Your goal is to understand its essence and help categorize it.
Project Title: ${project.title || "Untitled Project"}
Project Description: ${project.description || "No description available."}

Respond ONLY with a JSON object matching this schema, no other text or explanation:
{
  "summary": "A brief 1-2 sentence summary of the project.",
  "categories": ["category1", "category2", "category3"],
  "keywords": ["keyword1", "keyword2", "keyword3", "keyword4", "keyword5"]
}`;

            const completion = await websim.chat.completions.create({
                messages: [ { role: "user", content: llmPrompt } ],
                json: true,
            });

            const analysisResult = JSON.parse(completion.content);

            await room.collection(PROJECT_INSIGHT_COLLECTION).create({
                projectId: project.id,
                projectTitle: project.title || "Untitled Project",
                projectThumbnailUrl: site?.id ? `https://images.websim.com/v1/site/${site.id}/600` : null,
                projectCreatorUsername: project.created_by?.username,
                projectUrl: site?.link_url || `https://websim.com/p/${project.id}`,
                llmAnalysis: analysisResult,
                // username (creator of insight) and createdAt are auto-added
            });
            // The subscription in App will update the insights prop, re-rendering this modal
        } catch (e) {
            console.error("Error generating insights:", e);
            setAnalysisError(`Failed to generate insights: ${e.message}`);
        } finally {
            setIsLoadingAnalysis(false);
        }
    };

    const handleVote = async (voteType) => {
        if (!projectInsight) return;
        if (!currentUser) {
            alert("Please log in to vote.");
            return;
        }

        // Check if user already voted this way
        const existingVote = votes.find(v => 
            v.projectInsightId === projectInsight.id && 
            v.username === currentUser.username && 
            v.vote === voteType
        );

        if (existingVote) {
            // Allow revoking vote
            await room.collection(INSIGHT_VOTE_COLLECTION).delete(existingVote.id);
        } else {
            // Remove opposite vote if exists
            const oppositeVoteType = voteType === 'up' ? 'down' : 'up';
            const existingOppositeVote = votes.find(v => 
                v.projectInsightId === projectInsight.id && 
                v.username === currentUser.username && 
                v.vote === oppositeVoteType
            );
            if (existingOppositeVote) {
                await room.collection(INSIGHT_VOTE_COLLECTION).delete(existingOppositeVote.id);
            }
            // Create new vote
            await room.collection(INSIGHT_VOTE_COLLECTION).create({
                projectInsightId: projectInsight.id,
                vote: voteType,
                 // username and createdAt are auto-added
            });
        }
    };

    const insightVotes = projectInsight ? votes.filter(v => v.projectInsightId === projectInsight.id) : [];
    const score = insightVotes.reduce((acc, vote) => acc + (vote.vote === 'up' ? 1 : -1), 0);
    
    const userVote = projectInsight && currentUser ? insightVotes.find(v => v.projectInsightId === projectInsight.id && v.username === currentUser.username) : null;

    const connectedProjects = useMemo(() => {
        if (!projectInsight || !projectInsight.llmAnalysis) return [];
        return allInsights.filter(otherInsight => {
            if (otherInsight.projectId === project.id || !otherInsight.llmAnalysis) return false;
            const sharedCategories = otherInsight.llmAnalysis.categories?.some(cat => projectInsight.llmAnalysis.categories?.includes(cat));
            const sharedKeywords = otherInsight.llmAnalysis.keywords?.some(kw => projectInsight.llmAnalysis.keywords?.includes(kw));
            return sharedCategories || sharedKeywords;
        }).map(insight => {
            const sharedCats = projectInsight.llmAnalysis.categories?.filter(cat => insight.llmAnalysis.categories?.includes(cat)) || [];
            const sharedKws = projectInsight.llmAnalysis.keywords?.filter(kw => insight.llmAnalysis.keywords?.includes(kw)) || [];
            return { ...insight, sharedTags: [...new Set([...sharedCats, ...sharedKws])] };
        });
    }, [projectInsight, allInsights, project.id]);


    return (
        <div className="modal" onClick={onClose}>
            <div className="modal-content" onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                    <h2>{project.title || 'Untitled Project'} - Insights</h2>
                    <button onClick={onClose} className="close-button" aria-label="Close modal">&times;</button>
                </div>

                {isLoadingAnalysis && <div className="loading-spinner" role="status" aria-busy="true">Generating analysis...</div>}
                {analysisError && <div className="error-message" role="alert">{analysisError}</div>}

                {!projectInsight && !isLoadingAnalysis && (
                    <div className="actions">
                        <p>No insights available for this project yet.</p>
                        <button onClick={handleGenerateInsights} disabled={isLoadingAnalysis || !currentUser}>
                            {currentUser ? "Generate Insights with AI" : "Log in to Generate Insights"}
                        </button>
                    </div>
                )}

                {projectInsight && projectInsight.llmAnalysis && (
                    <>
                        <div className="insight-section">
                            <h4>AI Summary</h4>
                            <p>{projectInsight.llmAnalysis.summary}</p>
                        </div>
                        <div className="insight-section">
                            <h4>AI Categories</h4>
                            <ul className="tag-list">
                                {projectInsight.llmAnalysis.categories?.map(cat => <li key={cat}>{cat}</li>)}
                            </ul>
                        </div>
                        <div className="insight-section">
                            <h4>AI Keywords</h4>
                            <ul className="tag-list">
                                {projectInsight.llmAnalysis.keywords?.map(kw => <li key={kw}>{kw}</li>)}
                            </ul>
                        </div>
                        <div className="insight-section">
                            <h4>Voting</h4>
                            <p>Current Score: {score}</p>
                            <div className="actions">
                                <button 
                                    onClick={() => handleVote('up')} 
                                    disabled={!currentUser || isLoadingAnalysis}
                                    className={userVote?.vote === 'up' ? 'secondary' : ''}
                                >
                                    👍 Upvote {userVote?.vote === 'up' ? '(Voted)' : ''}
                                </button>
                                <button 
                                    onClick={() => handleVote('down')} 
                                    disabled={!currentUser || isLoadingAnalysis}
                                    className={userVote?.vote === 'down' ? 'secondary' : ''}
                                >
                                    👎 Downvote {userVote?.vote === 'down' ? '(Voted)' : ''}
                                </button>
                            </div>
                             <small>Analyzed by: <UserDisplay username={projectInsight.username} /></small>
                        </div>
                        
                        {connectedProjects.length > 0 && (
                            <div className="insight-section">
                                <h4>Potentially Connected Projects ({connectedProjects.length})</h4>
                                <ul className="connections-list">
                                    {connectedProjects.slice(0, 5).map(conn => ( // Show top 5 connections
                                        <li key={conn.id}>
                                            <a href={conn.projectUrl || `https://websim.com/p/${conn.projectId}`} target="_blank" rel="noopener noreferrer">
                                                <h5>{conn.projectTitle}</h5>
                                            </a>
                                            {conn.projectCreatorUsername && <small>By: <UserDisplay username={conn.projectCreatorUsername} /></small>}
                                            <p className="shared-tags">Shared: {conn.sharedTags.join(', ')}</p>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </>
                )}
            </div>
        </div>
    );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);