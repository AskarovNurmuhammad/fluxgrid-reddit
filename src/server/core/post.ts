import { reddit } from '@devvit/web/server';

export const createPost = async () => {
  return await reddit.submitCustomPost({
    title: '⚡ FluxGrid Daily — Route power to all 3 nodes!',
  });
};
