# WriteTextFileRequest


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**path** | **string** |  | [default to undefined]
**content** | **string** |  | [default to undefined]
**version** | **string** | The version read; 409 when the file changed since. Leave out to overwrite | [optional] [default to undefined]
**create** | **boolean** | Create a new file; 409 when it exists | [optional] [default to undefined]

## Example

```typescript
import { WriteTextFileRequest } from './api';

const instance: WriteTextFileRequest = {
    path,
    content,
    version,
    create,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
