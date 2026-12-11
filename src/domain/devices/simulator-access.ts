/** Un compte de développement (`dev` dans D1) garde le trainer simulé et le tapis simulé en ligne. */
export const keepsSimulator = (user: { dev?: boolean } | undefined): boolean => user?.dev === true;
