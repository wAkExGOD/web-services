import DataLoader from 'dataloader';
import { Injectable } from '@nestjs/common';

@Injectable()
export class DataLoaderProvider {
  usersLoader = new DataLoader(async (keys: readonly string[]) => {
    return keys.map(id => ({ id, name: `User ${id}`, createdAt: new Date() }));
  });
} 
