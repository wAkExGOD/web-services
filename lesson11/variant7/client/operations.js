import { gql } from '@apollo/client/core'

const GAME = gql`
  fragment GameState on Game {
    id
    revision
    status
    hostId
    turnId
    turnDeadline
    serverTime
    winnerId
    players {
      id
      name
      ready
    }
    yourFleet {
      row
      col
      length
      direction
    }
    shots {
      playerId
      row
      col
      result
      automatic
      sunkCells {
        row
        col
      }
    }
  }
`
const SESSION = gql`
  fragment TokenPair on Session {
    user {
      id
      name
    }
    accessToken
    refreshToken
    accessExpiresIn
  }
`

export const ME = gql`
  query Me {
    me {
      id
      name
    }
  }
`
export const MY_GAMES = gql`
  query MyGames {
    myGames {
      id
      status
      hostId
      players {
        id
        name
        ready
      }
    }
  }
`
export const GET_GAME = gql`
  query GetGame($id: ID!) {
    game(id: $id) {
      ...GameState
    }
  }
  ${GAME}
`
export const GAME_UPDATED = gql`
  subscription GameUpdated($id: ID!) {
    gameUpdated(id: $id) {
      ...GameState
    }
  }
  ${GAME}
`
export const REGISTER = gql`
  mutation Register($input: CredentialsInput!) {
    register(input: $input) {
      id
      name
    }
  }
`
export const LOGIN = gql`
  mutation Login($input: LoginInput!) {
    login(input: $input) {
      ...TokenPair
    }
  }
  ${SESSION}
`
export const REFRESH = gql`
  mutation Refresh($input: RefreshInput!) {
    refresh(input: $input) {
      ...TokenPair
    }
  }
  ${SESSION}
`
export const LOGOUT = gql`
  mutation Logout {
    logout
  }
`
export const CREATE = gql`
  mutation Create {
    createGame {
      ...GameState
    }
  }
  ${GAME}
`
export const JOIN = gql`
  mutation Join($id: ID!) {
    joinGame(id: $id) {
      ...GameState
    }
  }
  ${GAME}
`
export const PLACE = gql`
  mutation Place($id: ID!, $ships: [ShipInput!]!) {
    placeFleet(id: $id, ships: $ships) {
      ...GameState
    }
  }
  ${GAME}
`
export const START = gql`
  mutation Start($id: ID!) {
    startGame(id: $id) {
      ...GameState
    }
  }
  ${GAME}
`
export const END = gql`
  mutation EndGame($id: ID!) {
    endGame(id: $id) {
      ...GameState
    }
  }
  ${GAME}
`
export const FIRE = gql`
  mutation Fire($id: ID!, $row: Int!, $col: Int!, $revision: Int!) {
    fire(id: $id, row: $row, col: $col, revision: $revision) {
      ...GameState
    }
  }
  ${GAME}
`
