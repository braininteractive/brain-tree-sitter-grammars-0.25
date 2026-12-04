import { lazy, Suspense } from 'react';
import {
  createBrowserRouter,
  Link,
  NavLink,
  Outlet,
  RouterProvider,
  useLoaderData,
  useNavigate,
  useParams,
  type LoaderFunctionArgs,
  type RouteObject,
} from 'react-router-dom';

interface Project {
  id: string;
  name: string;
  members: number;
}

async function projectsLoader(): Promise<Project[]> {
  const res = await fetch('/api/projects');
  return res.json();
}

async function projectLoader({ params, request }: LoaderFunctionArgs): Promise<Project> {
  const res = await fetch(`/api/projects/${params.projectId}`, { signal: request.signal });
  if (!res.ok) throw new Response('Not Found', { status: 404 });
  return res.json() as Promise<Project>;
}

const Settings = lazy(() => import('./settings'));

function Layout() {
  return (
    <div className="layout">
      <nav>
        <NavLink to="/" end className={({ isActive }) => (isActive ? 'active' : undefined)}>
          Home
        </NavLink>
        <NavLink to="/projects">Projects</NavLink>
        <NavLink to="/settings">Settings</NavLink>
      </nav>
      <main>
        <Suspense fallback={<div className="spinner" aria-label="loading" />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}

function ProjectList() {
  const projects = useLoaderData() as Project[];
  return (
    <ul>
      {projects.map((p) => (
        <li key={p.id}>
          <Link to={`/projects/${p.id}`}>{p.name}</Link> &middot; {p.members} members
        </li>
      ))}
    </ul>
  );
}

function ProjectDetail() {
  const { projectId } = useParams<{ projectId: string }>();
  const project = useLoaderData() as Awaited<ReturnType<typeof projectLoader>>;
  const navigate = useNavigate();
  return (
    <section>
      <h1>
        {project.name} <small>#{projectId}</small>
      </h1>
      <button onClick={() => navigate(-1)}>Back</button>
    </section>
  );
}

const routes = [
  {
    path: '/',
    element: <Layout />,
    errorElement: <p>Oops &mdash; page not found.</p>,
    children: [
      { index: true, element: <h1>Welcome</h1> },
      { path: 'projects', loader: projectsLoader, element: <ProjectList /> },
      { path: 'projects/:projectId', loader: projectLoader, element: <ProjectDetail /> },
      { path: 'settings', element: <Settings /> },
    ],
  },
] satisfies RouteObject[];

const router = createBrowserRouter(routes, { basename: import.meta.env.BASE_URL });

export default function App() {
  return <RouterProvider router={router} />;
}
