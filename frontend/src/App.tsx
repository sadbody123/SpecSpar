import { Navigate, useRoutes } from "react-router-dom";
import ReviewStudio from "./rehearsal/ReviewStudio";

export default function App() {
  const element = useRoutes([
    {
      path: "/",
      element: <ReviewStudio />,
      children: [
        { index: true, element: null },
        { path: "new", element: null },
        { path: "demo/:sampleID", element: null },
        { path: "sessions/:sessionID", element: null },
        { path: "*", element: <Navigate to="/" replace /> },
      ],
    },
  ]);
  return element;
}
