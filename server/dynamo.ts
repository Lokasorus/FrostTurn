import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import type { PlanRecord, RecordValue, Repository } from './repository';

export class DynamoRepository implements Repository {
  constructor(
    private readonly tableName: string,
    private readonly client = DynamoDBDocumentClient.from(new DynamoDBClient({})),
  ) {}

  async get(pk: string) {
    const { Item } = await this.client.send(new GetCommand({ TableName: this.tableName, Key: { pk }, ConsistentRead: true }));
    const value = Item?.value as RecordValue | undefined;
    return value && value.expiresAt * 1000 > Date.now() ? value : null;
  }

  async create(pk: string, value: RecordValue) {
    await this.client.send(new PutCommand({ TableName: this.tableName, Item: { pk, value, expiresAt: value.expiresAt }, ConditionExpression: 'attribute_not_exists(pk)' }));
  }

  async update(pk: string, version: number, value: PlanRecord) {
    try {
      await this.client.send(new PutCommand({
        TableName: this.tableName,
        Item: { pk, value, expiresAt: value.expiresAt },
        ConditionExpression: '#value.#plan.#version = :version AND #expires > :now',
        ExpressionAttributeNames: { '#value': 'value', '#plan': 'plan', '#version': 'version', '#expires': 'expiresAt' },
        ExpressionAttributeValues: { ':version': version, ':now': Math.floor(Date.now() / 1000) },
      }));
      return true;
    } catch (error) {
      if (error instanceof Error && error.name === 'ConditionalCheckFailedException') return false;
      throw error;
    }
  }
}
