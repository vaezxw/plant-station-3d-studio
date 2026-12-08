pipeline {
  agent any

  parameters {
    choice(name: 'DEPLOY_ENV', choices: ['test', 'prod'], description: '构建发布环境：test（测试）/ prod（生产）')
  }

  environment {
    APP_NAME = 'plant-3d-studio'
    IMAGE_TAG = "registry.company.local/iot/${APP_NAME}:${params.DEPLOY_ENV}-${env.BUILD_NUMBER}"
  }

  stages {
    stage('Install & Build') {
      steps {
        sh 'corepack enable || true'
        sh 'pnpm install --frozen-lockfile'
        sh "pnpm run build:${params.DEPLOY_ENV}"
      }
    }

    stage('Build & Push Docker Image') {
      steps {
        sh "docker build --build-arg BUILD_ENV=${params.DEPLOY_ENV} -t ${IMAGE_TAG} ."
        sh "docker push ${IMAGE_TAG}"
      }
    }

    stage('Deploy to Linux Server') {
      steps {
        sshagent(['linux-deploy-key']) {
          sh """
            ssh -o StrictHostKeyChecking=no deploy@target-linux-ip '
              cd /opt/plant-3d-studio &&
              BUILD_NUMBER=${params.DEPLOY_ENV}-${env.BUILD_NUMBER} docker compose pull plant-3d-studio &&
              BUILD_NUMBER=${params.DEPLOY_ENV}-${env.BUILD_NUMBER} docker compose up -d plant-3d-studio &&
              docker image prune -f
            '
          """
        }
      }
    }
  }
}
