// The contour code is a separate download. An offline pack asks for it in
// advance, from pages that must not pull in the map renderer to do so.
export const loadContours = () => import('./contourProtocol');
